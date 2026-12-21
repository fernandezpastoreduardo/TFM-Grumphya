#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

readonly EXPECTED_SECRETS=(
  admin_settings
  audit_writer_settings
  api_tls.crt
  api_tls.key
  database_settings
  grumphya_env
  internal_tls_ca.crt
  mail_settings
  openai_key
  openai_settings
  postgres_admin_settings
  postgres_tls.crt
  postgres_tls.key
  security_alert_settings
  web_tls.crt
  web_tls.key
)
readonly IMAGE_NAMES=(api web database proxy)
readonly SHA_PATTERN='^[0-9a-f]{40}$'
readonly HELPER_VERSION=17
readonly FAILED_RELEASE_DIAGNOSTICS_RETAINED=3
readonly DEFAULT_ROOT=/opt/grumphya
readonly MIN_FREE_BYTES_DEFAULT=536870912

if [[ ${GRUMPHYA_TESTING:-0} == 1 ]]; then
  ROOT=${GRUMPHYA_ROOT:-$DEFAULT_ROOT}
  DEPLOY_HELPER_PATH=${GRUMPHYA_DEPLOY_HELPER_PATH:-"$ROOT/usr/local/sbin/grumphya-deploy"}
else
  ROOT=$DEFAULT_ROOT
  DEPLOY_HELPER_PATH=/usr/local/sbin/grumphya-deploy
fi
STATE_DIR="$ROOT/state"
RELEASES_DIR="$ROOT/releases"
SECRETS_DIR="$ROOT/.secrets"
ENV_FILE="$ROOT/.env.production"
ADDITIONAL_SITES_DIR="$ROOT/integrations/sites"
ADDITIONAL_COMPOSE_FILE="$ROOT/integrations/compose.yaml"
LOCK_FD=9
DEPLOY_TEMP_DIR=''
ROLLOUT_IN_PROGRESS=0
SECURITY_ALERTS_PROFILE_ACTIVE=
AUDIT_KEY_STAGING_FILE=''
AUDIT_PUBLIC_STAGING_FILE=''

cleanup_audit_key_staging() {
  [[ -z $AUDIT_KEY_STAGING_FILE ]] || rm -f -- "$AUDIT_KEY_STAGING_FILE"
  [[ -z $AUDIT_PUBLIC_STAGING_FILE ]] || rm -f -- "$AUDIT_PUBLIC_STAGING_FILE"
}
trap cleanup_audit_key_staging EXIT

die() {
  printf 'grumphya-deploy: %s\n' "$1" >&2
  exit 1
}

log() {
  printf 'grumphya-deploy: %s\n' "$1" >&2
}

require_sha() {
  [[ ${1:-} =~ $SHA_PATTERN ]] || die 'invalid deployment SHA'
}

parse_bytes() {
  local value=${1:-}
  [[ $value =~ ^[1-9][0-9]{0,9}$ ]] || die 'invalid bundle size'
  printf '%s' "$((10#$value))"
}

require_root() {
  if [[ ${GRUMPHYA_TESTING:-0} != 1 && $EUID -ne 0 ]]; then
    die 'must run as root through the restricted deployment gateway'
  fi
}

ensure_layout() {
  mkdir -p "$STATE_DIR" "$RELEASES_DIR" "$ROOT/incoming"
  chmod 700 "$STATE_DIR" "$RELEASES_DIR" "$ROOT/incoming"
  exec 9>"$STATE_DIR/deploy.lock"
  flock -x "$LOCK_FD"
}

read_state() {
  local name=$1 value=''
  local file="$STATE_DIR/$name"
  [[ -f $file ]] || return 0
  IFS= read -r value < "$file" || true
  if [[ -n $value ]]; then
    require_sha "$value"
  fi
  printf '%s' "$value"
}

write_state() {
  local name=$1 value=$2 tmp="$STATE_DIR/.$1.$$"
  if [[ -n $value ]]; then
    require_sha "$value"
    printf '%s\n' "$value" > "$tmp"
  else
    : > "$tmp"
  fi
  chmod 600 "$tmp"
  mv -f "$tmp" "$STATE_DIR/$name" || {
    rm -f -- "$tmp"
    return 1
  }
}

release_is_complete() {
  local sha=$1 dir="$RELEASES_DIR/$1"
  [[ -d $dir && -f $dir/compose.production.yaml && -f $dir/release.env && \
    -f $dir/images.tar && -d $dir/docker && -f $dir/docker/Caddyfile && \
    -d $dir/migrations && -L $dir/.secrets && -e $dir/.secrets ]] || return 1
  [[ $(read_release_sha "$dir/release.env") == "$sha" ]]
}

read_release_sha() {
  local env_file=$1 line key value found=''
  while IFS= read -r line || [[ -n $line ]]; do
    [[ $line == *=* ]] || continue
    key=${line%%=*}
    value=${line#*=}
    if [[ $key == DEPLOY_SHA ]]; then
      [[ -z $found ]] || return 1
      found=$value
    fi
  done < "$env_file"
  printf '%s' "$found"
}

# Keys the API refuses to start without. They must be present in grumphya_env
# before rollout; checked by name only, values are never printed.
readonly REQUIRED_API_ENV_KEYS=(ACCESS_TOKEN_SECRET LOGIN_CHALLENGE_SECRET ANONYMOUS_IP_HMAC_SECRET)

check_required_api_settings() {
  local key
  for key in "${REQUIRED_API_ENV_KEYS[@]}"; do
    grep -Eq "^${key}=[^[:space:]]+" "$SECRETS_DIR/grumphya_env" ||
      die "required API setting $key is missing from grumphya_env"
  done
}

check_secrets() {
  local secret secret_path mode
  [[ -d $SECRETS_DIR && ! -L $SECRETS_DIR ]] || die 'VPS secrets directory is missing or invalid'
  [[ ! -e $SECRETS_DIR/internal_tls_ca.key && ! -L $SECRETS_DIR/internal_tls_ca.key ]] ||
    die 'the internal TLS CA private key must remain offline'
  [[ -r $ENV_FILE && -f $ENV_FILE && ! -L $ENV_FILE ]] || die 'VPS production environment file is missing or invalid'
  for secret in "${EXPECTED_SECRETS[@]}"; do
    [[ -r $SECRETS_DIR/$secret && -f $SECRETS_DIR/$secret && ! -L $SECRETS_DIR/$secret ]] ||
      die 'a required VPS secret file is missing or invalid'
  done
  mode=$(stat -c '%a' "$SECRETS_DIR") || die 'cannot inspect VPS secrets permissions'
  if [[ ${GRUMPHYA_TESTING:-0} != 1 ]]; then
    [[ $(stat -c '%u' "$SECRETS_DIR") == 0 ]] || die 'VPS secrets must be owned by root'
  fi
  (( (8#$mode & 077) == 0 )) || die 'VPS secrets directory permissions are too broad'

  for secret in "${EXPECTED_SECRETS[@]}" "$ENV_FILE"; do
    if [[ $secret == /* ]]; then
      secret_path=$secret
    else
      secret_path="$SECRETS_DIR/$secret"
    fi
    mode=$(stat -c '%a' "$secret_path") || die 'cannot inspect VPS secret permissions'
    if [[ ${GRUMPHYA_TESTING:-0} != 1 ]]; then
      [[ $(stat -c '%u' "$secret_path") == 0 ]] || die 'VPS secrets must be owned by root'
    fi
    (( (8#$mode & 077) == 0 )) || die 'VPS secret file permissions are too broad'
  done
  check_required_api_settings
}

check_tools() {
  local tool
  for tool in docker env flock tar sha256sum df awk wc head mktemp mv cp rm find sort grep stat tr install; do
    command -v "$tool" >/dev/null 2>&1 || die "required command is unavailable: $tool"
  done
  docker compose version >/dev/null 2>&1 || die 'Docker Compose v2 is unavailable'
  docker info >/dev/null 2>&1 || die 'Docker daemon is unavailable'
}

check_current_release() {
  local current
  current=$(read_state current)
  if [[ -n $current ]]; then
    release_is_complete "$current" || die 'current release state is incomplete; refusing deployment'
    compose_for "$RELEASES_DIR/$current" config --quiet >/dev/null ||
      die 'current production Compose configuration is invalid'
    verify_release_images "$current" || die 'current release images are unavailable; refusing deployment'
  fi
  printf '%s' "$current"
}

compose_for() {
  local dir=$1 ingress_internal=''
  local audit_manifest_file=/dev/null audit_signature_file=/dev/null
  local -a release_env_unsets=(
    -u API_IMAGE -u WEB_IMAGE -u DATABASE_IMAGE -u PROXY_IMAGE -u DEPLOY_SHA
    -u POSTGRES_MAJOR -u POSTGRES_DATA_MOUNT -u POSTGRES_DATA_DIRECTORY -u POSTGRES_VOLUME
  )
  local -a compose_files=(--file "$dir/compose.production.yaml")
  shift
  if [[ -f $dir/release-manifest.json && -f $dir/release-manifest.sig ]]; then
    audit_manifest_file=$dir/release-manifest.json
    audit_signature_file=$dir/release-manifest.sig
  fi
  if [[ -n ${AUDIT_REFRESH_STAGE_DIR:-} ]]; then
    audit_manifest_file=$AUDIT_REFRESH_STAGE_DIR/release-manifest.json
    audit_signature_file=$AUDIT_REFRESH_STAGE_DIR/release-manifest.sig
  fi
  if [[ -f $ADDITIONAL_COMPOSE_FILE && -d $ADDITIONAL_SITES_DIR ]]; then
    ingress_internal=$(docker network inspect --format '{{.Internal}}' \
      development-security-ingress 2>/dev/null) || ingress_internal=''
    if [[ $ingress_internal == true ]]; then
      compose_files+=(--file "$ADDITIONAL_COMPOSE_FILE")
    else
      log 'optional Caddy sites disabled: development-security-ingress is absent or not internal'
    fi
  fi
  env "${release_env_unsets[@]}" \
    AUDIT_MANIFEST_FILE="$audit_manifest_file" \
    AUDIT_MANIFEST_SIGNATURE_FILE="$audit_signature_file" \
    GRUMPHYA_SECRETS_DIR="$SECRETS_DIR" \
    GRUMPHYA_ADDITIONAL_SITES_DIR="$ADDITIONAL_SITES_DIR" \
    docker compose --project-name grumphya \
    --env-file "$ENV_FILE" \
    --env-file "$dir/release.env" \
    "${compose_files[@]}" "$@"
}

capture_security_alert_profile() {
  local running_monitor
  running_monitor=$(docker ps --quiet \
    --filter label=com.docker.compose.project=grumphya \
    --filter label=com.docker.compose.service=security-monitor) ||
    die 'cannot determine whether the security monitor is active'
  if [[ -n $running_monitor ]]; then
    SECURITY_ALERTS_PROFILE_ACTIVE=1
  else
    SECURITY_ALERTS_PROFILE_ACTIVE=0
  fi
}

compose_up_release() {
  local dir=$1
  shift
  if [[ $SECURITY_ALERTS_PROFILE_ACTIVE == 1 ]]; then
    compose_for "$dir" --profile security-alerts up "$@"
  else
    compose_for "$dir" up "$@"
  fi
}

verify_active_security_monitor_revision() {
  local sha=$1 monitor_container active_sha startup_stage=''
  [[ $SECURITY_ALERTS_PROFILE_ACTIVE == 1 ]] || return 0
  monitor_container=$(docker ps --quiet \
    --filter label=com.docker.compose.project=grumphya \
    --filter label=com.docker.compose.service=security-monitor 2>/dev/null) ||
    die 'cannot determine the active security monitor revision'
  [[ -n $monitor_container && $monitor_container != *$'\n'* ]] ||
    die 'active security monitor is missing or ambiguous after rollout'
  active_sha=$(docker exec "$monitor_container" node -p \
    'process.env.DEPLOY_SHA || ""' 2>/dev/null) || active_sha=''
  if [[ $active_sha != "$sha" ]]; then
    if [[ $active_sha =~ $SHA_PATTERN ]]; then
      die "active security monitor revision mismatch (expected $sha, observed $active_sha)"
    fi
    startup_stage=$(docker logs --tail 200 "$monitor_container" 2>/dev/null |
      sed -nE \
        -e 's/^SECURITY_MONITOR_ENTRYPOINT_FAILED stage=(secret_validation|evidence_directory_setup|runtime_secret_directory_setup|secret_installation|privilege_drop)$/entrypoint:\1/p' \
        -e 's/^SECURITY_ALERT_MONITOR_START_FAILED stage=(settings|release_identity|mail_service|host_event_key|evidence_setup|evidence_verify|evidence_prune|delivery_setup|monitor_setup|filesystem_observer_setup|udp_configuration|authenticated_listener|event_listener|filesystem_observer_check)$/monitor:\1/p' |
      tail -n 1) || startup_stage=''
    case "$startup_stage" in
      entrypoint:*)
        die "security monitor entrypoint failed at stage ${startup_stage#entrypoint:} (expected release $sha)"
        ;;
      monitor:*)
        die "security monitor process failed at startup stage ${startup_stage#monitor:} (expected release $sha)"
        ;;
    esac
    die "active security monitor revision mismatch (expected $sha, observed revision unavailable or invalid)"
  fi
}

free_bytes() {
  local path=$1 blocks
  blocks=$(df -Pk "$path" | awk 'NR == 2 { print $4 }')
  [[ $blocks =~ ^[0-9]+$ ]] || die 'cannot determine available disk space'
  printf '%s' "$((blocks * 1024))"
}

check_free_space() {
  local payload_bytes=$1 docker_root required min_free root_free docker_free
  min_free=${GRUMPHYA_DEPLOY_MIN_FREE_BYTES:-$MIN_FREE_BYTES_DEFAULT}
  [[ $min_free =~ ^[1-9][0-9]{0,11}$ ]] || die 'invalid minimum free-space setting'
  # Bundle, extracted image archive, and Docker's unpacked layer writes may
  # coexist during docker load. Keep an additional reserve for a small VPS.
  required=$((payload_bytes * 3 + min_free))
  root_free=$(free_bytes "$ROOT")
  docker_root=$(docker info --format '{{.DockerRootDir}}') || die 'cannot locate Docker image storage'
  [[ -d $docker_root ]] || die 'Docker image storage directory is unavailable'
  docker_free=$(free_bytes "$docker_root")
  (( root_free >= required && docker_free >= required )) || die 'insufficient free disk space for a safe deployment'
}

validate_bundle_listing() {
  local archive=$1 listing="$1.entries" entry
  tar -tzf "$archive" > "$listing" || die 'deployment bundle archive is invalid'
  while IFS= read -r entry; do
    case "${entry:0:1}" in
      -|d) ;;
      *) die 'bundle contains a non-regular file or directory' ;;
    esac
  done < <(tar -tvzf "$archive")
  while IFS= read -r entry; do
    [[ $entry == . || $entry == ./ ]] && continue
    [[ $entry == ./* ]] && entry=${entry#./}
    [[ -n $entry ]] || die 'bundle contains an empty path'
    case "$entry" in
      /*|../*|*/../*|*/..|..|./*|*/./*) die 'bundle contains an unsafe path' ;;
      compose.production.yaml|release.env|images.tar|release-manifest.json|release-manifest.sig|docker|docker/*|migrations|migrations/*) ;;
      *) die 'bundle contains an unexpected path' ;;
    esac
  done < "$listing"
  grep -Eq '^([.]/)?compose.production.yaml$' "$listing" || die 'bundle is missing Compose configuration'
  grep -Eq '^([.]/)?release.env$' "$listing" || die 'bundle is missing release metadata'
  grep -Eq '^([.]/)?images.tar$' "$listing" || die 'bundle is missing container images'
  grep -Eq '^([.]/)?docker/Caddyfile$' "$listing" || die 'bundle is missing the Caddy configuration'
  grep -Eq '^([.]/)?migrations/?$|^([.]/)?migrations/' "$listing" || die 'bundle is missing migrations'
}

read_grumphya_setting() {
  local setting_name=$1 line
  [[ -r $SECRETS_DIR/grumphya_env ]] || return 0
  while IFS= read -r line || [[ -n $line ]]; do
    [[ $line == "$setting_name="* ]] || continue
    printf '%s' "${line#*=}"
    return 0
  done < "$SECRETS_DIR/grumphya_env"
}

audit_integration_enabled() {
  [[ $(read_grumphya_setting AUDIT_ENABLED) == true ]]
}

validate_audit_attestation() {
  local dir=$1 sha=$2 manifest="$1/release-manifest.json" signature="$1/release-manifest.sig"
  local public_key temporary_dir
  audit_integration_enabled || return 0
  [[ -f $manifest && ! -L $manifest ]] || die 'audit integration is enabled but the release manifest is missing'
  [[ -f $signature && ! -L $signature ]] || die 'audit integration is enabled but the release signature is missing'
  public_key=$(read_grumphya_setting AUDIT_RELEASE_MANIFEST_PUBLIC_KEY)
  [[ -n $public_key ]] || die 'audit integration is enabled but its manifest public key is missing'
  public_key=${public_key//\\n/$'\n'}
  grep -Fq '"environment":"production"' "$manifest" || die 'release attestation is not for production'
  grep -Fq "\"deploymentSha\":\"$sha\"" "$manifest" || die 'release attestation SHA does not match the requested release'
  # The API image runs as the unprivileged node user. Copy only the public
  # verification inputs into a temporary directory with read-only permissions;
  # mounting the release's root-owned 0600 files would make the verifier fail
  # before it can inspect the signature.
  temporary_dir=$(mktemp -d "$ROOT/incoming/audit-verify.XXXXXXXX")
  chmod 755 "$temporary_dir"
  if ! install -m 0444 "$manifest" "$temporary_dir/release-manifest.json" ||
    ! install -m 0444 "$signature" "$temporary_dir/release-manifest.sig" ||
    ! printf '%s\n' "$public_key" > "$temporary_dir/public-key.pem" ||
    ! chmod 0444 "$temporary_dir/public-key.pem"; then
    rm -rf "$temporary_dir"
    die 'release attestation inputs could not be staged for verification'
  fi
  if ! docker run --rm --network none --entrypoint node \
    --volume "$temporary_dir:/audit:ro" \
    "grumphya-api:$sha" \
    /workspace/scripts/verify-release-manifest.mjs \
    /audit/release-manifest.json /audit/release-manifest.sig \
    /audit/public-key.pem "$sha" >/dev/null 2>&1; then
    rm -rf "$temporary_dir"
    die 'release attestation signature verification failed'
  fi
  rm -rf "$temporary_dir"
}

validate_release_env() {
  local dir=$1 sha=$2 line key value
  local seen=' ' API_IMAGE='' WEB_IMAGE='' DATABASE_IMAGE='' PROXY_IMAGE='' DEPLOY_SHA=''
  local POSTGRES_MAJOR='' POSTGRES_DATA_MOUNT='' POSTGRES_DATA_DIRECTORY='' POSTGRES_VOLUME=''
  while IFS= read -r line || [[ -n $line ]]; do
    [[ $line =~ ^([A-Z_]+)=([A-Za-z0-9_./:@-]+)$ ]] || die 'release metadata has invalid syntax'
    key=${BASH_REMATCH[1]}
    value=${BASH_REMATCH[2]}
    case "$key" in
      API_IMAGE|WEB_IMAGE|DATABASE_IMAGE|PROXY_IMAGE|DEPLOY_SHA|POSTGRES_MAJOR|POSTGRES_DATA_MOUNT|POSTGRES_DATA_DIRECTORY|POSTGRES_VOLUME) ;;
      *) die 'release metadata contains an unexpected key' ;;
    esac
    [[ $seen != *" $key "* ]] || die 'release metadata contains a duplicate key'
    seen+="$key "
    case "$key" in
      API_IMAGE) API_IMAGE=$value ;;
      WEB_IMAGE) WEB_IMAGE=$value ;;
      DATABASE_IMAGE) DATABASE_IMAGE=$value ;;
      PROXY_IMAGE) PROXY_IMAGE=$value ;;
      DEPLOY_SHA) DEPLOY_SHA=$value ;;
      POSTGRES_MAJOR) POSTGRES_MAJOR=$value ;;
      POSTGRES_DATA_MOUNT) POSTGRES_DATA_MOUNT=$value ;;
      POSTGRES_DATA_DIRECTORY) POSTGRES_DATA_DIRECTORY=$value ;;
      POSTGRES_VOLUME) POSTGRES_VOLUME=$value ;;
    esac
  done < "$dir/release.env"
  [[ -n $DEPLOY_SHA && -n $API_IMAGE && -n $WEB_IMAGE && -n $DATABASE_IMAGE && -n $PROXY_IMAGE && \
    -n $POSTGRES_MAJOR && -n $POSTGRES_DATA_MOUNT && -n $POSTGRES_DATA_DIRECTORY && -n $POSTGRES_VOLUME ]] ||
    die 'release metadata is incomplete'
  [[ $DEPLOY_SHA == "$sha" ]] || die 'release metadata SHA does not match requested deployment'
  [[ $API_IMAGE == "grumphya-api:$sha" && \
    $WEB_IMAGE == "grumphya-web:$sha" && \
    $DATABASE_IMAGE == "grumphya-database:$sha" && \
    $PROXY_IMAGE == "grumphya-proxy:$sha" ]] ||
    die 'release image tags do not match the requested SHA'
  case "$POSTGRES_MAJOR:$POSTGRES_DATA_MOUNT:$POSTGRES_DATA_DIRECTORY:$POSTGRES_VOLUME" in
    17:/var/lib/postgresql/data:/var/lib/postgresql/data:grumphya-production-postgres) ;;
    19:/var/lib/postgresql:/var/lib/postgresql/19/docker:grumphya-production-postgres-pg19) ;;
    *) die 'release PostgreSQL major and versioned volume settings are inconsistent' ;;
  esac
  RELEASE_POSTGRES_MAJOR=$POSTGRES_MAJOR
  RELEASE_POSTGRES_DATA_MOUNT=$POSTGRES_DATA_MOUNT
  RELEASE_POSTGRES_DATA_DIRECTORY=$POSTGRES_DATA_DIRECTORY
  RELEASE_POSTGRES_VOLUME=$POSTGRES_VOLUME
}

validate_postgres_volume_ready() {
  local database_image=$1
  [[ $RELEASE_POSTGRES_MAJOR == 19 ]] || return 0
  docker volume inspect grumphya-production-postgres >/dev/null 2>&1 ||
    die 'PostgreSQL 17 source volume is missing; refusing a major upgrade'
  docker volume inspect "$RELEASE_POSTGRES_VOLUME" >/dev/null 2>&1 ||
    die 'versioned PostgreSQL 19 target volume is missing; refusing a major upgrade'
  docker run --rm --network none \
    --volume "$RELEASE_POSTGRES_VOLUME:$RELEASE_POSTGRES_DATA_MOUNT:ro" \
    --env "PGDATA=$RELEASE_POSTGRES_DATA_DIRECTORY" \
    --env "POSTGRES_DATA_MOUNT=$RELEASE_POSTGRES_DATA_MOUNT" \
    --entrypoint sh "$database_image" -ec \
    'test "$(cat "$PGDATA/PG_VERSION")" = 19 && test -s "$POSTGRES_DATA_MOUNT/.grumphya-pg19-migration-verified"' >/dev/null 2>&1 ||
    die 'versioned PostgreSQL 19 volume lacks verified restored data; refusing a major upgrade'
}

install_release_helper() {
  local source=$1 version temporary
  [[ -f $source && ! -L $source ]] || die 'release is missing its deployment helper'
  bash -n "$source" || die 'release deployment helper has invalid shell syntax'
  version=$(sed -nE 's/^readonly HELPER_VERSION=([0-9]+)$/\1/p' "$source")
  [[ $version =~ ^[0-9]+$ ]] || die 'release deployment helper version is missing or invalid'
  (( 10#$version >= HELPER_VERSION )) || die 'release deployment helper is older than the installed helper'

  mkdir -p "${DEPLOY_HELPER_PATH%/*}"
  temporary=$(mktemp "${DEPLOY_HELPER_PATH}.XXXXXXXX")
  if [[ ${GRUMPHYA_TESTING:-0} == 1 ]]; then
    install -m 0755 "$source" "$temporary" || die 'cannot stage the release deployment helper'
  else
    install -o root -g root -m 0755 "$source" "$temporary" || die 'cannot stage the release deployment helper'
  fi
  mv -f -- "$temporary" "$DEPLOY_HELPER_PATH" || {
    rm -f -- "$temporary"
    die 'cannot activate the release deployment helper'
  }
  log "deployment helper updated to version $version from the validated release"
}

provision_audit_signing_key() {
  [[ $# -eq 0 ]] || die 'usage: provision-audit-signing-key'
  require_root
  ensure_layout
  check_secrets
  check_tools
  audit_integration_enabled || die 'audit integration is disabled'

  local staging public_file setting line current_sha temporary_env current
  current_sha=$(read_state current)
  [[ $current_sha =~ $SHA_PATTERN ]] || die 'current release is unavailable'
  current="$RELEASES_DIR/$current_sha"
  release_is_complete "$current_sha" || die 'current release is unavailable'
  staging=$(mktemp "$ROOT/incoming/audit-signing-key.XXXXXXXX")
  public_file=$(mktemp "$ROOT/incoming/audit-signing-public.XXXXXXXX")
  AUDIT_KEY_STAGING_FILE=$staging
  AUDIT_PUBLIC_STAGING_FILE=$public_file
  chmod 600 "$staging" "$public_file"
  head -c 16385 > "$staging" || die 'audit signing key could not be received'
  if (( $(wc -c < "$staging") > 16384 )); then
    die 'audit signing key exceeds the allowed size'
  fi
  [[ -s $staging ]] || die 'audit signing key is empty'

  setting=$(read_grumphya_setting AUDIT_RELEASE_MANIFEST_PUBLIC_KEY)
  setting=${setting//\\n/$'\n'}
  [[ -n $setting ]] || die 'audit release public key is unavailable'
  printf '%s\n' "$setting" > "$public_file"
  if ! docker run --rm --network none --user 0:0 \
    --volume "$staging:/audit/private.pem:ro" \
    --volume "$public_file:/audit/public.pem:ro" \
    --entrypoint node "grumphya-api:$current_sha" -e '
      const { readFileSync } = require("node:fs");
      const { createPrivateKey, createPublicKey } = require("node:crypto");
      const privateKey = createPrivateKey(readFileSync("/audit/private.pem"));
      const configuredPublicKey = createPublicKey(readFileSync("/audit/public.pem"));
      const derivedPublicKey = createPublicKey(privateKey);
      const configuredDer = configuredPublicKey.export({ type: "spki", format: "der" });
      const derivedDer = derivedPublicKey.export({ type: "spki", format: "der" });
      if (!configuredDer.equals(derivedDer)) process.exit(1);
    ' >/dev/null 2>&1; then
    die 'audit signing key does not match the configured release public key'
  fi

  if [[ ${GRUMPHYA_TESTING:-0} == 1 ]]; then
    install -m 0600 "$staging" "$SECRETS_DIR/audit_release_signing_key"
  else
    install -o root -g root -m 0600 "$staging" "$SECRETS_DIR/audit_release_signing_key"
  fi
  setting="$SECRETS_DIR/audit_release_signing_key"
  temporary_env="$ENV_FILE.$$.tmp"
  : > "$temporary_env"
  chmod 600 "$temporary_env"
  while IFS= read -r line || [[ -n $line ]]; do
    if [[ $line == AUDIT_RELEASE_SIGNING_KEY_FILE=* ]]; then
      continue
    fi
    printf '%s\n' "$line" >> "$temporary_env"
  done < "$ENV_FILE"
  printf 'AUDIT_RELEASE_SIGNING_KEY_FILE=%s\n' "$setting" >> "$temporary_env"
  mv -f -- "$temporary_env" "$ENV_FILE"

  compose_for "$current" up -d --no-build --no-deps --force-recreate --wait api >/dev/null ||
    die 'API could not restart with the audit signing key'
  log 'audit release signing key provisioned and API restarted'
}

is_approved_illuminado_repricing_migration() {
  local name=$1 content=$2 normalized_sql expected_sql
  local marker='-- deployment-data-rewrite: retroactive-illuminado-price'
  [[ $name == '034_illuminado_price_retroactive.sql' ]] || return 1
  grep -Fq -- "$marker" <<< "$content" || return 1
  normalized_sql=$(sed -E '/^[[:space:]]*(--|$)/d; s/[[:space:]]+/ /g' <<< "$content" |
    tr '\n' ' ' | sed -E 's/ +/ /g; s/^ //; s/ $//')
  expected_sql="UPDATE plans SET monthly_price_eur = 3.00 WHERE code = 'ILUMINADO'; UPDATE simulated_purchases purchase SET amount_eur = 3.00 FROM subscriptions subscription WHERE purchase.subscription_id = subscription.id AND subscription.plan_code = 'ILUMINADO';"
  [[ $normalized_sql == "$expected_sql" ]]
}

is_approved_application_error_context_redaction_migration() {
  local name=$1 content=$2 normalized_sql expected_sql
  local marker='-- deployment-data-rewrite: redact-application-error-context'
  [[ $name == '036_redact_application_error_context.sql' ]] || return 1
  grep -Fq -- "$marker" <<< "$content" || return 1
  normalized_sql=$(sed -E '/^[[:space:]]*(--|$)/d; s/[[:space:]]+/ /g' <<< "$content" |
    tr '\n' ' ' | sed -E 's/ +/ /g; s/^ //; s/ $//')
  expected_sql='UPDATE application_error_events SET context_json = NULL WHERE context_json IS NOT NULL;'
  [[ $normalized_sql == "$expected_sql" ]]
}

is_approved_audit_contract_migration() {
  local name=$1 content=$2 without_allowed_drop allowed_drop_count
  local marker='-- deployment-schema-change: replace-audit-resource-check'
  local allowed_drop='ALTER TABLE audit.evidence DROP CONSTRAINT IF EXISTS evidence_resource_check;'

  [[ $name == '040_audit_contract_beta_d02.sql' ]] || return 1
  grep -Fq -- "$marker" <<< "$content" || return 1
  allowed_drop_count=$(grep -Fxc -- "$allowed_drop" <<< "$content")
  [[ $allowed_drop_count == 1 ]] || return 1

  without_allowed_drop=$(sed "\\|^${allowed_drop}$|d" <<< "$content")
  if grep -Eiq '(^|[^[:alnum:]_])(DROP|TRUNCATE|DELETE|UPDATE)([^[:alnum:]_]|$)' <<< "$without_allowed_drop" ||
    grep -Eiq 'ALTER[[:space:]]+TABLE[^;]*(RENAME|TYPE|SET[[:space:]]+NOT[[:space:]]+NULL|DROP)' <<< "$without_allowed_drop"; then
    return 1
  fi
  return 0
}

is_approved_audit_writer_migration() {
  local name=$1 content=$2 expected_hash actual_hash
  local marker='-- deployment-schema-change: add-audit-writer-upsert'
  expected_hash='5badbebbd75eb3fd53f8aaba7a5f3613826a7606a4a13664e3147783c3bd9d0f'

  [[ $name == '041_audit_writer_upsert.sql' ]] || return 1
  grep -Fq -- "$marker" <<< "$content" || return 1
  actual_hash=$(printf '%s\n' "$content" | sha256sum | awk '{print $1}')
  [[ $actual_hash == "$expected_hash" ]]
}

is_approved_audit_evidence_shape_migration() {
  local name=$1 content=$2 expected_hash actual_hash
  local marker='-- deployment-schema-change: replace-audit-evidence-shape-check'
  expected_hash='06f6d9d1ab999b1882886a1ad2f7aa508cc35578f63458b5997990c66ac87731'

  [[ $name == '042_audit_evidence_shape.sql' ]] || return 1
  grep -Fq -- "$marker" <<< "$content" || return 1
  actual_hash=$(printf '%s\n' "$content" | sha256sum | awk '{print $1}')
  [[ $actual_hash == "$expected_hash" ]]
}

is_approved_descargate_lighthouse_migration() {
  local name=$1 content=$2 expected_hash actual_hash
  expected_hash='bc49ec4fec886f474f552e9ab1062aa78080441e99357c9487465d35dfcb2a36'

  [[ $name == '047_admin_lighthouse_quality_descargate.sql' ]] || return 1
  actual_hash=$(printf '%s\n' "$content" | sha256sum | awk '{print $1}')
  [[ $actual_hash == "$expected_hash" ]]
}

is_approved_audit_reattestation_migration() {
  local name=$1 content=$2 expected_hash actual_hash
  local marker='-- deployment-schema-change: allow-release-reattestation'
  expected_hash='2b7953342f3cf9e25638adb1c5c875484f0c8fa6906e7a18619356b292ba3399'

  [[ $name == '048_audit_release_reattestation.sql' ]] || return 1
  grep -Fq -- "$marker" <<< "$content" || return 1
  actual_hash=$(printf '%s\n' "$content" | sha256sum | awk '{print $1}')
  [[ $actual_hash == "$expected_hash" ]]
}

migrations_compatible() {
  local previous_dir=$1 candidate_dir=$2 file name old_content new_content normalized_content
  local marker='-- deployment-rollback-compatible: true'
  local destructive='(^|[^[:alnum:]_])(DROP|TRUNCATE|DELETE|UPDATE)([^[:alnum:]_]|$)'
  local alter_destructive='ALTER[[:space:]]+TABLE[^;]*([^[:alnum:]_])(DROP|RENAME|TYPE)([^[:alnum:]_]|$)|ALTER[[:space:]]+TABLE[^;]*([^[:alnum:]_])SET[[:space:]]+NOT[[:space:]]+NULL([^[:alnum:]_]|$)'

  for file in "$previous_dir"/migrations/*.sql; do
    [[ -f $file ]] || continue
    name=${file##*/}
    [[ -f $candidate_dir/migrations/$name ]] || {
      log "migration compatibility blocked: removed migration $name"
      return 1
    }
    old_content=$(<"$file")
    new_content=$(<"$candidate_dir/migrations/$name")
    [[ $old_content == "$new_content" ]] || {
      log "migration compatibility blocked: modified migration $name"
      return 1
    }
  done

  for file in "$candidate_dir"/migrations/*.sql; do
    [[ -f $file ]] || continue
    name=${file##*/}
    [[ -f $previous_dir/migrations/$name ]] && continue
    new_content=$(<"$file")
    normalized_content=$(printf '%s' "$new_content" | tr '[:lower:]' '[:upper:]')
    if ! grep -Fq -- "$marker" <<< "$new_content"; then
      log "migration compatibility blocked: new migration $name lacks the compatibility marker"
      return 1
    fi
    if [[ $normalized_content =~ $destructive || $normalized_content =~ $alter_destructive ]]; then
      if is_approved_illuminado_repricing_migration "$name" "$new_content" ||
        is_approved_application_error_context_redaction_migration "$name" "$new_content" ||
        is_approved_audit_contract_migration "$name" "$new_content" ||
        is_approved_audit_writer_migration "$name" "$new_content" ||
        is_approved_audit_evidence_shape_migration "$name" "$new_content" ||
        is_approved_descargate_lighthouse_migration "$name" "$new_content" ||
        is_approved_audit_reattestation_migration "$name" "$new_content"; then
        continue
      fi
      log "migration compatibility blocked: new migration $name contains a destructive operation"
      return 1
    fi
  done
}

validate_previous_release() {
  local previous=$1
  [[ -n $previous ]] || return 0
  release_is_complete "$previous" || die 'previous release state is incomplete; refusing rollback'
  compose_for "$RELEASES_DIR/$previous" config --quiet >/dev/null ||
    die 'previous production Compose configuration is invalid'
  verify_release_images "$previous" || die 'previous release images are unavailable; refusing deployment'
}

load_release_images() {
  local dir=$1 sha=$2 image
  docker load --input "$dir/images.tar" >/dev/null || die 'container image archive could not be loaded'
  for image in "grumphya-api:$sha" "grumphya-web:$sha" "grumphya-database:$sha" "grumphya-proxy:$sha"; do
    docker image inspect "$image" >/dev/null 2>&1 || die 'loaded image archive is missing an expected image'
  done
}

verify_release_images() {
  local sha=$1 image
  for image in "grumphya-api:$sha" "grumphya-web:$sha" "grumphya-database:$sha" "grumphya-proxy:$sha"; do
    docker image inspect "$image" >/dev/null 2>&1 || return 1
  done
}

verify_bootstrap_revision() {
  local api_container=$1 web_container=$2 sha=$3
  docker exec --env NODE_EXTRA_CA_CERTS=/run/secrets/internal_tls_ca.crt "$api_container" node -e \
    'fetch("https://127.0.0.1:3000/api/health").then(async response => { const body = await response.json(); if (!response.ok || body.status !== "ok" || body.revision !== process.argv[1]) process.exit(1); }).catch(() => process.exit(1))' \
    "$sha" >/dev/null || die 'running API health revision does not match bootstrap SHA'
  docker exec "$web_container" sh -c \
    'test -s /usr/share/nginx/html/build.json && grep -Eq "\\\"revision\\\"[[:space:]]*:[[:space:]]*\\\"$1\\\"" /usr/share/nginx/html/build.json' \
    sh "$sha" >/dev/null || die 'running web build revision does not match bootstrap SHA'
}

clear_pending_state() {
  rm -f -- "$STATE_DIR/deploying" "$STATE_DIR/deploying_previous" \
    "$STATE_DIR/deploying_security_alerts_active"
}

prune_failed_release_diagnostics() {
  local index file
  local -a files=()
  while IFS= read -r file; do
    files+=("$file")
  done < <(ls -1t -- "$STATE_DIR"/failed-release-*.log 2>/dev/null || true)
  for ((index = FAILED_RELEASE_DIAGNOSTICS_RETAINED; index < ${#files[@]}; index++)); do
    rm -f -- "${files[index]}"
  done
}

# Keeps the failing release's container state and logs on the VPS, root-only,
# before the rollback replaces its containers. Output is never printed to the
# workflow log: service logs can contain configuration details.
capture_failed_release_diagnostics() {
  local sha=$1 dir=$2 file
  file="$STATE_DIR/failed-release-$sha.log"
  (
    umask 077
    {
      printf 'Failed release %s captured at %s before rollback.\n' \
        "$sha" "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
      compose_for "$dir" ps -a 2>&1 || true
      compose_for "$dir" logs --no-color --timestamps --tail 300 2>&1 || true
    } > "$file"
  ) || true
  prune_failed_release_diagnostics
  log "failed release diagnostics saved as root-only file in $STATE_DIR"
}

recover_pending_state() {
  local pending current previous saved_profile_state
  [[ -f $STATE_DIR/deploying ]] || return 0
  pending=$(read_state deploying)
  current=$(read_state current)
  previous=$(read_state deploying_previous)
  [[ -n $pending && -n $current ]] || die 'incomplete interrupted deployment journal; refusing further changes'
  if [[ $current == "$pending" ]]; then
    release_is_complete "$current" || die 'completed deployment journal points to an incomplete release'
    verify_release_images "$current" || die 'completed deployment journal images are unavailable'
    clear_pending_state
    return 0
  fi
  release_is_complete "$current" || die 'interrupted deployment has no complete last-known-good release'
  verify_release_images "$current" || die 'last-known-good images are unavailable for interrupted deployment recovery'
  if [[ -e $STATE_DIR/deploying_security_alerts_active ]]; then
    saved_profile_state=$(cat "$STATE_DIR/deploying_security_alerts_active") ||
      die 'interrupted deployment security profile state is unreadable'
    [[ $saved_profile_state == 0 || $saved_profile_state == 1 ]] ||
      die 'interrupted deployment security profile state is invalid'
    SECURITY_ALERTS_PROFILE_ACTIVE=$saved_profile_state
  elif [[ -z $SECURITY_ALERTS_PROFILE_ACTIVE ]]; then
    capture_security_alert_profile
  fi
  log "recovering interrupted deployment by restoring release $current"
  compose_up_release "$RELEASES_DIR/$current" -d --no-build --wait >/dev/null ||
    die 'interrupted deployment recovery could not restore the last-known-good release'
  write_state previous "$previous"
  prune_old_releases "$current" "$previous"
  clear_pending_state
  log "interrupted deployment recovered to release $current"
}

deploy_exit_recovery() {
  local exit_code=$1 pending_sha
  if (( ROLLOUT_IN_PROGRESS == 1 )); then
    trap - EXIT
    log 'deployment exited before its state was committed; attempting journaled rollback'
    pending_sha=$(read_state deploying)
    if [[ -n $pending_sha && -d $RELEASES_DIR/$pending_sha ]]; then
      capture_failed_release_diagnostics "$pending_sha" "$RELEASES_DIR/$pending_sha"
    fi
    if recover_pending_state; then
      ROLLOUT_IN_PROGRESS=0
    else
      log 'journaled rollback could not complete; persistent volumes were left untouched'
    fi
    rm -rf -- "$DEPLOY_TEMP_DIR"
    DEPLOY_TEMP_DIR=''
    exit "$exit_code"
  fi
  if [[ -n $DEPLOY_TEMP_DIR ]]; then
    rm -rf -- "$DEPLOY_TEMP_DIR"
    DEPLOY_TEMP_DIR=''
  fi
}

prune_old_releases() {
  local current=$1 previous=$2 dir sha image
  for dir in "$RELEASES_DIR"/*; do
    [[ -d $dir ]] || continue
    sha=${dir##*/}
    [[ $sha =~ $SHA_PATTERN ]] || continue
    [[ $sha == "$current" || $sha == "$previous" ]] && continue
    for image in "grumphya-api:$sha" "grumphya-web:$sha" "grumphya-database:$sha" "grumphya-proxy:$sha"; do
      docker image rm "$image" >/dev/null 2>&1 || true
    done
    rm -rf -- "$dir"
  done
}

preflight() {
  [[ $# -eq 2 ]] || die 'usage: preflight <sha> <bytes>'
  local sha=$1 bytes current
  require_sha "$sha"
  bytes=$(parse_bytes "$2")
  require_root
  ensure_layout
  check_secrets
  check_tools
  recover_pending_state
  current=$(check_current_release)
  check_free_space "$bytes"
  printf '%s\n' "${current:-none}"
}

deploy() {
  [[ $# -eq 3 ]] || die 'usage: deploy <sha> <bytes> <sha256>'
  local sha=$1 bytes=$2 expected_hash=$3 payload_bytes actual_bytes actual_hash
  local previous original_previous candidate_dir release_path temp_dir bundle_dir
  require_sha "$sha"
  payload_bytes=$(parse_bytes "$bytes")
  [[ $expected_hash =~ ^[0-9a-f]{64}$ ]] || die 'invalid bundle SHA-256'
  require_root
  ensure_layout
  check_secrets
  check_tools
  recover_pending_state
  previous=$(check_current_release)
  [[ -n $previous ]] || die 'no current release exists; bootstrap the running production stack before deployment'
  capture_security_alert_profile
  original_previous=$(read_state previous)
  validate_previous_release "$original_previous"
  check_free_space "$payload_bytes"

  temp_dir=$(mktemp -d "$ROOT/incoming/$sha.XXXXXXXX")
  DEPLOY_TEMP_DIR=$temp_dir
  bundle_dir="$temp_dir/bundle.tar.gz"
  candidate_dir="$temp_dir/release"
  release_path="$RELEASES_DIR/$sha"
  trap 'if [[ -n ${DEPLOY_TEMP_DIR:-} ]]; then rm -rf -- "$DEPLOY_TEMP_DIR"; fi' EXIT
  # Bound stdin before writing: a compromised authorized key must not be able
  # to fill the VPS disk by claiming a small preflight size and streaming more.
  head -c "$((payload_bytes + 1))" > "$bundle_dir" || die 'failed to receive deployment bundle'
  actual_bytes=$(wc -c < "$bundle_dir" | tr -d '[:space:]')
  [[ $actual_bytes == "$payload_bytes" ]] || die 'deployment bundle size does not match preflight'
  actual_hash=$(sha256sum "$bundle_dir" | awk '{print $1}')
  [[ $actual_hash == "$expected_hash" ]] || die 'deployment bundle SHA-256 verification failed'
  log "release bundle received and SHA-256 verified for $sha ($actual_bytes bytes)"
  validate_bundle_listing "$bundle_dir"
  [[ ! -e $release_path ]] || die 'release directory already exists'
  mkdir -m 700 "$candidate_dir"
  tar --no-same-owner -xzf "$bundle_dir" -C "$candidate_dir"
  ln -s "$SECRETS_DIR" "$candidate_dir/.secrets"
  validate_release_env "$candidate_dir" "$sha"
  if [[ -n $previous ]]; then
    migrations_compatible "$RELEASES_DIR/$previous" "$candidate_dir" ||
      die 'migrations are not safe for application rollback'
  fi

  compose_for "$candidate_dir" config --quiet >/dev/null || die 'candidate production Compose configuration is invalid'
  log "release contents and rollback compatibility validated for $sha"
  log "loading scanned release images for $sha"
  load_release_images "$candidate_dir" "$sha"
  validate_postgres_volume_ready "grumphya-database:$sha"
  log "scanned release images loaded for $sha"
  validate_audit_attestation "$candidate_dir" "$sha"
  mv "$candidate_dir" "$release_path"
  candidate_dir=$release_path
  install_release_helper "$release_path/docker/vps-deploy.sh"

  printf '%s\n' "$SECURITY_ALERTS_PROFILE_ACTIVE" > "$STATE_DIR/.deploying_security_alerts_active.$$"
  chmod 600 "$STATE_DIR/.deploying_security_alerts_active.$$"
  mv -f "$STATE_DIR/.deploying_security_alerts_active.$$" \
    "$STATE_DIR/deploying_security_alerts_active"
  write_state deploying_previous "$original_previous"
  write_state previous "$previous"
  write_state deploying "$sha"
  ROLLOUT_IN_PROGRESS=1
  trap 'deploy_exit_recovery $?' EXIT
  log "starting atomic Compose rollout for $sha"
  if compose_up_release "$candidate_dir" -d --no-build --wait >/dev/null; then
    verify_active_security_monitor_revision "$sha"
    log 'checking production AI providers before committing the release'
    compose_for "$candidate_dir" run --rm --no-deps -T api \
      sh /workspace/docker/api-entrypoint.sh node apps/api/dist/infrastructure/ai/production-ai-smoke.js >/dev/null ||
      die 'production AI provider smoke failed; restoring the previous release'
    log 'persisting signed audit evidence with the internal writer'
    compose_for "$candidate_dir" --profile audit-evidence run --rm --no-deps audit-writer >/dev/null ||
      die 'signed audit evidence persistence failed; restoring the previous release'
    write_state current "$sha"
    clear_pending_state
    ROLLOUT_IN_PROGRESS=0
    log "release $sha is healthy"
    prune_old_releases "$sha" "$previous"
    printf '%s\n' "$sha"
    return 0
  fi

  capture_failed_release_diagnostics "$sha" "$candidate_dir"
  if ! recover_pending_state; then
    die 'new release and automatic rollback both failed; inspect the VPS before retrying'
  fi
  ROLLOUT_IN_PROGRESS=0
  die 'new release failed; automatic rollback completed'
}

rollback() {
  [[ $# -eq 0 ]] || die 'usage: rollback'
  require_root
  ensure_layout
  check_secrets
  check_tools
  recover_pending_state
  local current previous
  current=$(read_state current)
  previous=$(read_state previous)
  [[ -n $current ]] || die 'there is no current release to roll back from'
  [[ -n $previous ]] || die 'there is no previous release to restore'
  release_is_complete "$current" || die 'current release state is incomplete'
  release_is_complete "$previous" || die 'previous release state is incomplete'
  verify_release_images "$current" || die 'current release images are unavailable'
  verify_release_images "$previous" || die 'previous release images are unavailable'
  capture_security_alert_profile
  compose_for "$RELEASES_DIR/$previous" config --quiet >/dev/null || die 'previous Compose configuration is invalid'
  compose_up_release "$RELEASES_DIR/$previous" -d --no-build --wait >/dev/null ||
    die 'previous release failed to become healthy; state was not changed'
  write_state current "$previous"
  write_state previous "$current"
  log "restored release $previous; current and previous have been swapped"
  printf '%s\n' "$previous"
}

status() {
  [[ $# -eq 0 ]] || die 'usage: status'
  require_root
  ensure_layout
  if [[ -f $STATE_DIR/deploying ]]; then
    check_secrets
    check_tools
    recover_pending_state
  fi
  local current
  current=$(read_state current)
  printf '%s\n' "${current:-none}"
}

security_monitor_status() {
  [[ $# -eq 0 ]] || die 'usage: security-monitor-status'
  require_root

  local monitor_container container_state=absent container_health=not-configured
  local container_image=not-available deploy_sha=not-available release_match=not_checked
  local raw_image='' image_sha='' raw_deploy_sha='' mount_record=''
  local evidence_volume_type=not-available evidence_volume_name=not-available
  local evidence_volume_mount=not-available evidence_volume_read_write=not-available
  local journal_integrity=not_checked journal_entries=not_checked journal_result=''
  local journal_result_pattern='^[{]"entries":(0|[1-9][0-9]*),"valid":true[}]$'
  local invalid_journal_pattern='^[{]"entries":(0|[1-9][0-9]*),"valid":false[}]$'
  local ps_failed=false

  monitor_container=$(docker ps -a --quiet \
    --filter label=com.docker.compose.project=grumphya \
    --filter label=com.docker.compose.service=security-monitor 2>/dev/null) || {
      monitor_container=''
      ps_failed=true
    }
  if [[ $ps_failed == true ]]; then
    container_state=unavailable
  elif [[ -n $monitor_container ]]; then
    if [[ $monitor_container == *$'\n'* ]]; then
      container_state=ambiguous
    else
      local raw_state raw_health
      raw_state=$(docker inspect --format '{{.State.Status}}' \
        "$monitor_container" 2>/dev/null) || raw_state=''
      case $raw_state in
        created|restarting|running|removing|paused|exited|dead) container_state=$raw_state ;;
        *) container_state=invalid ;;
      esac

      # The Compose service has no healthcheck; running must not imply healthy.
      container_health=not-configured

      raw_image=$(docker inspect --format '{{.Config.Image}}' \
        "$monitor_container" 2>/dev/null) || raw_image=''
      if [[ $raw_image =~ ^grumphya-api:([0-9a-f]{40})$ ]]; then
        container_image=$raw_image
        image_sha=${BASH_REMATCH[1]}
      else
        container_image=invalid
      fi

      raw_deploy_sha=$(docker inspect --format \
        '{{range .Config.Env}}{{if eq (printf "%.11s" .) "DEPLOY_SHA="}}{{slice . 11}}{{end}}{{end}}' \
        "$monitor_container" 2>/dev/null) || raw_deploy_sha=''
      if [[ $raw_deploy_sha =~ $SHA_PATTERN ]]; then
        deploy_sha=$raw_deploy_sha
      else
        deploy_sha=invalid
      fi
      if [[ -n $image_sha && $deploy_sha =~ $SHA_PATTERN ]]; then
        if [[ $image_sha == "$deploy_sha" ]]; then
          release_match=match
        else
          release_match=mismatch
        fi
      fi

      mount_record=$(docker inspect --format \
        '{{range .Mounts}}{{if eq .Destination "/var/lib/grumphya-security-alerts"}}{{.Type}}|{{.Name}}|{{.Destination}}|{{.RW}}{{end}}{{end}}' \
        "$monitor_container" 2>/dev/null) || mount_record=''
      if [[ $mount_record =~ ^(volume|bind|tmpfs)\|([a-zA-Z0-9][a-zA-Z0-9_.-]*)?\|/var/lib/grumphya-security-alerts\|(true|false)$ ]]; then
        evidence_volume_type=${BASH_REMATCH[1]}
        [[ -n ${BASH_REMATCH[2]} ]] && evidence_volume_name=${BASH_REMATCH[2]}
        evidence_volume_mount=/var/lib/grumphya-security-alerts
        evidence_volume_read_write=${BASH_REMATCH[3]}
      elif [[ -n $mount_record ]]; then
        evidence_volume_type=invalid
      else
        evidence_volume_type=missing
      fi

      if [[ $container_state == running && $evidence_volume_type == volume ]]; then
        journal_result=$(docker exec --user node "$monitor_container" node \
          apps/api/dist/infrastructure/security-events/security-alert-evidence.cli.js \
          verify 2>/dev/null) || journal_result=''
        if [[ $journal_result =~ $journal_result_pattern ]]; then
          journal_entries=${BASH_REMATCH[1]}
          journal_integrity=valid
        elif [[ $journal_result =~ $invalid_journal_pattern ]]; then
          journal_entries=${BASH_REMATCH[1]}
          journal_integrity=invalid
        else
          journal_entries=not_available
          journal_integrity=unavailable
        fi
      fi
    fi
  fi

  printf 'container_state=%s\ncontainer_health=%s\ncontainer_image=%s\nDEPLOY_SHA=%s\nrelease_match=%s\nevidence_volume_type=%s\nevidence_volume_name=%s\nevidence_volume_mount=%s\nevidence_volume_read_write=%s\njournal_entries=%s\njournal_integrity=%s\n' \
    "$container_state" "$container_health" "$container_image" "$deploy_sha" \
    "$release_match" "$evidence_volume_type" "$evidence_volume_name" \
    "$evidence_volume_mount" "$evidence_volume_read_write" "$journal_entries" \
    "$journal_integrity"
}

helper_version() {
  [[ $# -eq 0 ]] || die 'usage: helper-version'
  printf '%s\n' "$HELPER_VERSION"
}

readonly AUDIT_REFRESH_MAX_MANIFEST_BYTES=2097152
readonly AUDIT_REFRESH_SIGNATURE_PATTERN='^[A-Za-z0-9_-]{64,255}$'
# Constant script run inside the API container with its own database settings.
# It only reads the latest production attestation; no client input reaches it.
readonly AUDIT_REFRESH_READ_SCRIPT='
const { createPostgresPool } = require("./apps/api/dist/infrastructure/database/postgres-pool.js");
const pool = createPostgresPool();
pool.query("SELECT manifest, signature FROM audit.release_attestations WHERE environment = $1 ORDER BY observed_at DESC LIMIT 1", ["production"])
  .then((result) => {
    const row = result.rows[0];
    if (!row) throw new Error("no attestation");
    process.stdout.write(row.signature + "\n" + JSON.stringify(row.manifest) + "\n");
  })
  .catch(() => { process.exitCode = 1; })
  .finally(() => pool.end());
'

audit_refresh_read() {
  [[ $# -eq 0 ]] || die 'usage: audit-refresh-read'
  require_root
  ensure_layout
  check_secrets
  check_tools
  local current dir
  current=$(read_state current)
  [[ -n $current ]] && release_is_complete "$current" || die 'current release is incomplete; refusing audit refresh read'
  dir=$RELEASES_DIR/$current
  compose_for "$dir" run --rm --no-deps -T --workdir /workspace api sh /workspace/docker/api-entrypoint.sh node -e "$AUDIT_REFRESH_READ_SCRIPT" ||
    die 'cannot read the current audit attestation'
}

audit_refresh_write() {
  [[ $# -eq 0 ]] || die 'usage: audit-refresh-write'
  require_root
  ensure_layout
  check_secrets
  check_tools
  local current dir stage signature
  IFS= read -r signature || die 'missing refresh signature'
  [[ $signature =~ $AUDIT_REFRESH_SIGNATURE_PATTERN ]] || die 'invalid refresh signature format'
  current=$(read_state current)
  [[ -n $current ]] && release_is_complete "$current" || die 'current release is incomplete; refusing audit refresh write'
  dir=$RELEASES_DIR/$current
  stage=$(mktemp -d "$STATE_DIR/audit-refresh.XXXXXX") || die 'cannot create refresh staging directory'
  chmod 700 "$stage"
  # Clear the traps once fired: a RETURN trap outlives its function and would
  # run again, after `stage` is out of scope, on every later function return.
  trap 'rm -rf -- "${stage:-}"; trap - RETURN EXIT' RETURN EXIT
  head -c "$AUDIT_REFRESH_MAX_MANIFEST_BYTES" > "$stage/release-manifest.json"
  [[ -s $stage/release-manifest.json ]] || die 'empty refresh manifest'
  printf '%s\n' "$signature" > "$stage/release-manifest.sig"
  chmod 644 "$stage/release-manifest.json" "$stage/release-manifest.sig"
  if ! AUDIT_REFRESH_STAGE_DIR=$stage compose_for "$dir" --profile audit-evidence run --rm --no-deps audit-writer \
    >"$stage/writer.out" 2>"$stage/writer.err"; then
    # The writer prints only its own plain messages, never driver details.
    head -c 2048 "$stage/writer.err" >&2 || true
    die 'internal audit writer rejected the refreshed evidence'
  fi
  log 'audit evidence refresh persisted by the internal writer'
}

gateway() {
  [[ $# -eq 0 ]] || die 'usage: gateway'
  local command=${SSH_ORIGINAL_COMMAND:-}
  local sha bytes bundle_hash
  if [[ $command =~ ^preflight\ ([0-9a-f]{40})\ ([1-9][0-9]{0,9})$ ]]; then
    sha=${BASH_REMATCH[1]}
    bytes=${BASH_REMATCH[2]}
    exec "$0" preflight "$sha" "$bytes"
  fi
  if [[ $command =~ ^deploy\ ([0-9a-f]{40})\ ([1-9][0-9]{0,9})\ ([0-9a-f]{64})$ ]]; then
    sha=${BASH_REMATCH[1]}
    bytes=${BASH_REMATCH[2]}
    bundle_hash=${BASH_REMATCH[3]}
    exec "$0" deploy "$sha" "$bytes" "$bundle_hash"
  fi
  if [[ $command == rollback ]]; then
    exec "$0" rollback
  fi
  if [[ $command == status ]]; then
    exec "$0" status
  fi
  if [[ $command == security-monitor-status ]]; then
    exec "$0" security-monitor-status
  fi
  if [[ $command == provision-audit-signing-key ]]; then
    exec "$0" provision-audit-signing-key
  fi
  if [[ $command == helper-version ]]; then
    exec "$0" helper-version
  fi
  if [[ $command == audit-refresh-read ]]; then
    exec "$0" audit-refresh-read
  fi
  if [[ $command == audit-refresh-write ]]; then
    exec "$0" audit-refresh-write
  fi
  die 'SSH command rejected by deployment gateway'
}

bootstrap() {
  [[ $# -eq 1 ]] || die 'usage: bootstrap <sha>'
  local sha=$1 staging="$RELEASES_DIR/.bootstrap-$1.$$" migration_source
  local service container image_id image_name
  local container_api='' container_web=''
  require_sha "$sha"
  require_root
  ensure_layout
  [[ ! -e $STATE_DIR/current && ! -L $STATE_DIR/current ]] || die 'bootstrap refused because current state already exists'
  check_secrets
  check_tools
  [[ -f $ROOT/compose.production.yaml && -d $ROOT/docker && -f $ROOT/docker/Caddyfile ]] ||
    die 'bootstrap source configuration is incomplete'
  if [[ -d $ROOT/migrations ]]; then
    migration_source=$ROOT/migrations
  elif [[ -d $ROOT/apps/api/migrations ]]; then
    migration_source=$ROOT/apps/api/migrations
  else
    die 'bootstrap migration source is missing'
  fi

  for service in api web db proxy; do
    container=$(docker ps -q --filter 'label=com.docker.compose.project=grumphya' \
      --filter "label=com.docker.compose.service=$service") || die 'cannot inspect running production containers'
    [[ -n $container && $container != *$'\n'* ]] || die 'bootstrap requires exactly one running container per production service'
    [[ $(docker inspect --format '{{.State.Status}}' "$container") == running ]] ||
      die 'bootstrap requires every production service to be running'
    [[ $(docker inspect --format '{{.State.Health.Status}}' "$container" 2>/dev/null || true) == healthy ]] ||
      die 'bootstrap requires every production service to be healthy'
    image_id=$(docker inspect --format '{{.Image}}' "$container") || die 'cannot determine a running container image'
    case "$service" in
      api) container_api=$container; image_name=api ;;
      web) container_web=$container; image_name=web ;;
      db) image_name=database ;;
      proxy) image_name=proxy ;;
    esac
    docker image tag "$image_id" "grumphya-$image_name:$sha" || die 'cannot tag a running production image'
    [[ $(docker image inspect --format '{{.Id}}' "grumphya-$image_name:$sha") == "$image_id" ]] ||
      die 'tagged production image does not preserve the running image ID'
  done

  verify_bootstrap_revision "$container_api" "$container_web" "$sha"

  mkdir -m 700 "$staging"
  cp "$ROOT/compose.production.yaml" "$staging/compose.production.yaml"
  cp -R "$ROOT/docker" "$staging/docker"
  mkdir "$staging/migrations"
  cp "$migration_source"/*.sql "$staging/migrations/"
  ln -s "$SECRETS_DIR" "$staging/.secrets"
  cat > "$staging/release.env" <<EOF
API_IMAGE=grumphya-api:$sha
WEB_IMAGE=grumphya-web:$sha
DATABASE_IMAGE=grumphya-database:$sha
PROXY_IMAGE=grumphya-proxy:$sha
DEPLOY_SHA=$sha
POSTGRES_MAJOR=17
POSTGRES_DATA_MOUNT=/var/lib/postgresql/data
POSTGRES_DATA_DIRECTORY=/var/lib/postgresql/data
POSTGRES_VOLUME=grumphya-production-postgres
EOF
  docker save --output "$staging/images.tar" \
    "grumphya-api:$sha" "grumphya-web:$sha" \
    "grumphya-database:$sha" "grumphya-proxy:$sha" || die 'cannot save the running production images'
  validate_release_env "$staging" "$sha"
  compose_for "$staging" config --quiet >/dev/null || die 'bootstrapped Compose configuration is invalid'
  mv "$staging" "$RELEASES_DIR/$sha"
  write_state current "$sha"
  write_state previous ''
  log "bootstrapped currently running image IDs as release $sha; no containers or volumes were changed"
  printf '%s\n' "$sha"
}

main() {
  [[ $# -ge 1 ]] || die 'usage: preflight|deploy|rollback|status|security-monitor-status|helper-version|provision-audit-signing-key|bootstrap|gateway'
  local action=$1
  shift
  case "$action" in
    preflight) preflight "$@" ;;
    deploy) deploy "$@" ;;
    rollback) rollback "$@" ;;
    status) status "$@" ;;
    security-monitor-status) security_monitor_status "$@" ;;
    helper-version) helper_version "$@" ;;
    provision-audit-signing-key) provision_audit_signing_key "$@" ;;
    bootstrap) bootstrap "$@" ;;
    audit-refresh-read) audit_refresh_read "$@" ;;
    audit-refresh-write) audit_refresh_write "$@" ;;
    gateway) gateway "$@" ;;
    *) die 'unknown action' ;;
  esac
}

main "$@"
