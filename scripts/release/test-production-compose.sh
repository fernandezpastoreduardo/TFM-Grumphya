#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

readonly REPO_ROOT=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)
readonly SHA_PATTERN='^[0-9a-f]{40}$'
readonly SECURITY_ALERT_EVIDENCE_CLI="apps/api/dist/infrastructure/security-events/security-alert-evidence.cli.js"

usage() {
  printf 'Usage: %s <40-character-deploy-sha> [--validate-only|--audit-only]\n' "$0" >&2
  exit 2
}

[[ $# -ge 1 && $# -le 2 ]] || usage
readonly DEPLOY_SHA=$1
MODE=${2:-run}
[[ $DEPLOY_SHA =~ $SHA_PATTERN ]] || usage
[[ $MODE == run || $MODE == --validate-only || $MODE == --audit-only ]] || usage

readonly STACK_ID="grumphya-ci-${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-1}-$$"
readonly STACK_CHECKSUM=$(printf '%s' "$STACK_ID" | cksum | awk '{print $1}')
readonly NETWORK_SLOT=$((STACK_CHECKSUM % 254 + 1))
readonly EDGE_SUBNET="10.240.${NETWORK_SLOT}.0/24"
readonly EDGE_PROXY_IP="10.240.${NETWORK_SLOT}.254"
readonly BACKEND_SUBNET="10.241.${NETWORK_SLOT}.0/24"
readonly BACKEND_PROXY_IP="10.241.${NETWORK_SLOT}.254"
readonly HTTP_PORT=$((18000 + NETWORK_SLOT))
readonly HTTPS_PORT=$((40000 + NETWORK_SLOT))
readonly HOST_EVENT_UDP_PORT=$((50000 + NETWORK_SLOT))
readonly TEMP_ROOT=$(mktemp -d)
trap 'rm -rf -- "$TEMP_ROOT"' EXIT
readonly COMPOSE_FILE="$TEMP_ROOT/compose.production.yaml"
readonly OVERRIDE_FILE="$TEMP_ROOT/compose.ci.yaml"
readonly ENV_FILE="$TEMP_ROOT/.env.production"

mkdir -m 700 "$TEMP_ROOT/.secrets"
cp "$REPO_ROOT/docker/Caddyfile" "$TEMP_ROOT/docker-Caddyfile"
mkdir -m 700 "$TEMP_ROOT/docker"
mv "$TEMP_ROOT/docker-Caddyfile" "$TEMP_ROOT/docker/Caddyfile"
sed \
  -e "s|172[.]30[.]0[.]0/24|$EDGE_SUBNET|g" \
  -e "s|172[.]30[.]0[.]254|$EDGE_PROXY_IP|g" \
  -e "s|172[.]31[.]0[.]0/24|$BACKEND_SUBNET|g" \
  -e "s|172[.]31[.]0[.]254|$BACKEND_PROXY_IP|g" \
  -e "s|\"80:80\"|\"127.0.0.1:$HTTP_PORT:80\"|g" \
  -e "s|\"443:443\"|\"127.0.0.1:$HTTPS_PORT:443\"|g" \
  -e "s|\"443:443/udp\"|\"127.0.0.1:$HTTPS_PORT:443/udp\"|g" \
  "$REPO_ROOT/compose.production.yaml" > "$COMPOSE_FILE"

cat > "$OVERRIDE_FILE" <<EOF
volumes:
  grumphya-production-postgres:
    name: ${STACK_ID}-postgres
    labels:
      com.grumphya.ci.stack: ${STACK_ID}
  grumphya-production-avatars:
    name: ${STACK_ID}-avatars
    labels:
      com.grumphya.ci.stack: ${STACK_ID}
  grumphya-caddy-data:
    name: ${STACK_ID}-caddy-data
    labels:
      com.grumphya.ci.stack: ${STACK_ID}
  grumphya-caddy-config:
    name: ${STACK_ID}-caddy-config
    labels:
      com.grumphya.ci.stack: ${STACK_ID}
  security_alert_evidence:
    name: ${STACK_ID}-security-alert-evidence
    labels:
      com.grumphya.ci.stack: ${STACK_ID}
EOF

cat > "$ENV_FILE" <<EOF
DOMAIN=localhost
DEPLOY_SHA=$DEPLOY_SHA
GRUMPHYA_SECRETS_DIR=$TEMP_ROOT/.secrets
TEST_HTTP_PORT=$HTTP_PORT
TEST_HTTPS_PORT=$HTTPS_PORT
SECURITY_HOST_EVENT_PUBLISHED_BINDING=127.0.0.1:$HOST_EVENT_UDP_PORT:5515/udp
API_IMAGE=grumphya-api:$DEPLOY_SHA
WEB_IMAGE=grumphya-web:$DEPLOY_SHA
DATABASE_IMAGE=grumphya-database:$DEPLOY_SHA
PROXY_IMAGE=grumphya-proxy:$DEPLOY_SHA
EOF
if [[ $MODE == --audit-only ]]; then
  printf 'SECURITY_EVENT_MONITOR_HOST=security-monitor\n' >> "$ENV_FILE"
fi

cat > "$TEMP_ROOT/.secrets/grumphya_env" <<'EOF'
ACCESS_TOKEN_SECRET=ci-fake-access-token-secret-never-use-in-production-0000000000000000
LOGIN_CHALLENGE_SECRET=ci-fake-login-challenge-secret-never-use-in-production-000000000000
ANONYMOUS_IP_HMAC_SECRET=ci-fake-anonymous-ip-secret-never-use-in-production-0000000000000000
AUDIT_ENABLED=false
EOF
cat > "$TEMP_ROOT/.secrets/database_settings" <<'EOF'
PGDATABASE=grumphya_ci
PGUSER=grumphya_runtime
GRUMPHYA_DB_PASSWORD=ci-fake-database-password
EOF
cat > "$TEMP_ROOT/.secrets/postgres_admin_settings" <<'EOF'
POSTGRES_ADMIN_PASSWORD=ci-fake-postgres-admin-password
EOF
cat > "$TEMP_ROOT/.secrets/audit_writer_settings" <<'EOF'
PGDATABASE=grumphya_ci
PGUSER=grumphya_audit_writer
PGPASSWORD=ci-fake-audit-writer-password
AUDIT_RELEASE_MANIFEST_PUBLIC_KEY=ci-fake-public-key
AUDIT_RELEASE_MANIFEST_ALLOWED_KIDS=grumphya-release-2026
AUDIT_TECHNICAL_AUTH_ALLOWED_KIDS=ds-auditor-2026
EVALUATION_PROVIDER=openai
OPENAI_MODEL=gpt-5.4-mini
EOF
cat > "$TEMP_ROOT/.secrets/openai_settings" <<'EOF'
EVALUATION_PROVIDER=openai
OPENAI_MODEL=gpt-6-luna
OPENAI_ROAST_MODEL=gpt-6-luna
OPENAI_API_REGION=global
EOF
cat > "$TEMP_ROOT/.secrets/openai_key" <<'EOF'
OPENAI_API_KEY=ci-fake-openai-key-no-requests-are-made
EOF
cat > "$TEMP_ROOT/.secrets/mail_settings" <<'EOF'
MAIL_SMTP_HOST=smtp-test
MAIL_SMTP_PORT=465
MAIL_USERNAME=ci-fake-user
MAIL_PASSWORD=ci-fake-password
MAIL_FROM_ADDRESS=ci@example.invalid
EOF
cat > "$TEMP_ROOT/.secrets/security_alert_settings" <<'EOF'
SECURITY_ALERT_RECIPIENT=ci@example.invalid
EOF
node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("base64url") + "\n")' \
  > "$TEMP_ROOT/.secrets/host_security_event_key"
chmod 0600 \
  "$TEMP_ROOT/.secrets/mail_settings" \
  "$TEMP_ROOT/.secrets/security_alert_settings" \
  "$TEMP_ROOT/.secrets/host_security_event_key"
cat > "$TEMP_ROOT/.secrets/admin_settings" <<'EOF'
ADMIN_EMAIL=ci@example.invalid
ADMIN_PASSWORD=ci-fake-admin-password
EOF
POSTGRES_TEST_DATABASE=
POSTGRES_TEST_USER=
POSTGRES_TEST_PASSWORD=
while IFS='=' read -r setting_name setting_value; do
  case "$setting_name" in
    PGDATABASE) POSTGRES_TEST_DATABASE=$setting_value ;;
    PGUSER) POSTGRES_TEST_USER=$setting_value ;;
    GRUMPHYA_DB_PASSWORD) POSTGRES_TEST_PASSWORD=$setting_value ;;
  esac
done < "$TEMP_ROOT/.secrets/database_settings"
bash "$REPO_ROOT/scripts/security/generate-internal-tls.sh" "$TEMP_ROOT/.secrets"
openssl req -new -newkey rsa:2048 -nodes -sha256 \
  -keyout "$TEMP_ROOT/.secrets/smtp-test_tls.key" \
  -out "$TEMP_ROOT/.secrets/smtp-test_tls.csr" \
  -subj "/CN=smtp-test" >/dev/null 2>&1
cat > "$TEMP_ROOT/.secrets/smtp-test_tls.ext" <<'EOF'
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:smtp-test
EOF
openssl x509 -req -sha256 -days 1 \
  -in "$TEMP_ROOT/.secrets/smtp-test_tls.csr" \
  -CA "$TEMP_ROOT/.secrets/internal_tls_ca.crt" \
  -CAkey "$TEMP_ROOT/.secrets/internal_tls_ca.key" \
  -CAcreateserial \
  -extfile "$TEMP_ROOT/.secrets/smtp-test_tls.ext" \
  -out "$TEMP_ROOT/.secrets/smtp-test_tls.crt" >/dev/null 2>&1
chmod 0644 "$TEMP_ROOT/.secrets/smtp-test_tls.key"

cat >> "$OVERRIDE_FILE" <<EOF

services:
  security-monitor:
    secrets:
      - source: internal_tls_ca
        target: internal_tls_ca.crt
      - host_security_event_key
    environment:
      NODE_EXTRA_CA_CERTS: /run/secrets/internal_tls_ca.crt
  test-smtp:
    image: grumphya-api:$DEPLOY_SHA
    profiles: [security-alerts]
    command: ["node", "/workspace/scripts/fake-security-alert-smtp.mjs"]
    user: node
    volumes:
      - $REPO_ROOT/scripts/security/fixtures/fake-security-alert-smtp.mjs:/workspace/scripts/fake-security-alert-smtp.mjs:ro
      - $TEMP_ROOT/.secrets/smtp-test_tls.crt:/run/test-smtp/smtp-test.crt:ro
      - $TEMP_ROOT/.secrets/smtp-test_tls.key:/run/test-smtp/smtp-test.key:ro
    networks:
      egress:
        aliases: [smtp-test]
EOF

compose=(
  docker compose
  --project-name "$STACK_ID"
  --env-file "$ENV_FILE"
  --file "$COMPOSE_FILE"
  --file "$OVERRIDE_FILE"
)

if [[ $MODE == --validate-only ]]; then
  trap 'rm -rf -- "$TEMP_ROOT"' EXIT
  "${compose[@]}" config --quiet
  mkdir -m 700 "$TEMP_ROOT/sites"
  cp "$REPO_ROOT/docker/additional-sites/desarrolloseguro.caddy.example" \
    "$TEMP_ROOT/sites/desarrolloseguro.caddy"
  GRUMPHYA_ADDITIONAL_SITES_DIR="$TEMP_ROOT/sites" \
    "${compose[@]}" --file "$REPO_ROOT/docker/additional-sites.compose.yaml.example" \
    config --format json | node -e '
      const assert = require("node:assert/strict");
      let input = "";
      process.stdin.setEncoding("utf8");
      process.stdin.on("data", (chunk) => { input += chunk; });
      process.stdin.on("end", () => {
        const services = JSON.parse(input).services;
        assert.ok(services.proxy.networks["development-security-ingress"]);
        assert.ok(services.proxy.networks.edge);
        assert.ok(services.proxy.networks.backend);
        for (const name of ["api", "db", "web", "migrate"]) {
          assert.equal(services[name].networks["development-security-ingress"], undefined);
        }
        assert.equal(JSON.stringify(services).includes("development-security-edge"), false);
      });
    '
  rm -rf -- "$TEMP_ROOT"
  printf 'Base and optional production Compose configurations are valid with isolated test volumes.\n'
  exit 0
fi

readonly AUDIT_MANIFEST_FILE="$TEMP_ROOT/release-manifest.json"
readonly AUDIT_SIGNATURE_FILE="$TEMP_ROOT/release-manifest.sig"
cat > "$TEMP_ROOT/dependency-inventory.json" <<'EOF'
{"name":"audit-integration-fixture","version":"0.0.0","dependencies":{}}
EOF
cat > "$TEMP_ROOT/security-results.json" <<'EOF'
{"trivy":{"status":"passed"},"highRiskCount":0,"criticalRiskCount":0,"secretCount":0}
EOF
cat > "$TEMP_ROOT/compose-audit-evidence.json" <<'EOF'
{"tlsTransportVerified":true,"securityHeadersVerified":true,"networkSurfaceRestricted":true}
EOF
cat > "$TEMP_ROOT/browser-audit-evidence.json" <<'EOF'
{"responseTimeMs":210,"firstContentfulPaintMs":700,"interactionToNextPaintMs":32,"criticalAccessibilityViolations":0,"firstPartyCookiesOnly":true,"essentialStorageOnly":true,"thirdPartyOriginCount":1,"thirdPartyOriginsAllowlisted":true,"privacyChoiceSelected":true,"privacyPolicyVisible":true,"aiDisclosureVisible":true,"noticeAcknowledged":true}
EOF
CI_QUALITY_RESULT=success CI_E2E_RESULT=success CI_DEPENDENCY_RESULT=success \
  node "$REPO_ROOT/scripts/release/build-release-audit-evidence.mjs" \
  "$TEMP_ROOT/security-results.json" \
  "$TEMP_ROOT/compose-audit-evidence.json" \
  "$TEMP_ROOT/browser-audit-evidence.json" \
  "$TEMP_ROOT/audit-evidence.json"
node "$REPO_ROOT/scripts/release/create-release-manifest.mjs" \
  "$AUDIT_MANIFEST_FILE" \
  "$TEMP_ROOT/dependency-inventory.json" \
  "$TEMP_ROOT/security-results.json" \
  "$DEPLOY_SHA" \
  sha256:0000000000000000000000000000000000000000000000000000000000000001 \
  sha256:0000000000000000000000000000000000000000000000000000000000000002 \
  sha256:0000000000000000000000000000000000000000000000000000000000000003 \
  sha256:0000000000000000000000000000000000000000000000000000000000000004 \
  "$TEMP_ROOT/audit-evidence.json"
node --input-type=module - "$AUDIT_MANIFEST_FILE" "$AUDIT_SIGNATURE_FILE" \
  "$TEMP_ROOT/audit-attestation-private.pem" "$TEMP_ROOT/audit-attestation-public.pem" <<'NODE'
import { readFile, writeFile } from "node:fs/promises";
import { generateKeyPairSync, sign } from "node:crypto";

const [manifestPath, signaturePath, privatePath, publicPath] = process.argv.slice(2);
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
await writeFile(privatePath, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
await writeFile(publicPath, publicKey.export({ type: "spki", format: "pem" }), { mode: 0o644 });
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
const stableJson = (value) => {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, child]) => `${JSON.stringify(key)}:${stableJson(child)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
};
for (const envelope of Object.values(manifest.audit.envelopes)) {
  const unsigned = { ...envelope };
  delete unsigned.attestation;
  envelope.attestation.signature = sign(
    null,
    Buffer.from(stableJson(unsigned)),
    privateKey,
  ).toString("base64url");
}
await writeFile(manifestPath, stableJson(manifest), { mode: 0o600 });
await writeFile(signaturePath, sign(null, await readFile(manifestPath), privateKey).toString("base64url"), { mode: 0o600 });
NODE

audit_public_key_escaped=$(awk 'BEGIN { ORS="" } { gsub(/\r/, ""); printf "%s\\n", $0 }' \
  "$TEMP_ROOT/audit-attestation-public.pem")
cat > "$TEMP_ROOT/.secrets/audit_writer_settings" <<EOF
PGDATABASE=grumphya_ci
PGUSER=grumphya_audit_writer
PGPASSWORD=ci-fake-audit-writer-password
AUDIT_RELEASE_MANIFEST_PUBLIC_KEY=$audit_public_key_escaped
AUDIT_RELEASE_MANIFEST_ALLOWED_KIDS=grumphya-release-2026
AUDIT_TECHNICAL_AUTH_ALLOWED_KIDS=ds-auditor-2026
EVALUATION_PROVIDER=openai
OPENAI_MODEL=gpt-5.4-mini
EOF
cat >> "$ENV_FILE" <<EOF
AUDIT_MANIFEST_FILE=$AUDIT_MANIFEST_FILE
AUDIT_MANIFEST_SIGNATURE_FILE=$AUDIT_SIGNATURE_FILE
EOF

if ! docker info >/dev/null; then
  rm -rf -- "$TEMP_ROOT"
  printf 'Docker daemon is unavailable; production Compose smoke cannot run.\n' >&2
  exit 1
fi
if [[ $MODE != --audit-only ]]; then
  bash "$REPO_ROOT/scripts/release/test-caddy-additional-sites.sh" \
    "grumphya-proxy:$DEPLOY_SHA" "$TEMP_ROOT/.secrets/internal_tls_ca.crt"
fi
started=0

cleanup() {
  local status=$1 volume label
  trap - EXIT ERR
  set +e
  if (( started == 1 )); then
    docker rm --force "$STACK_ID-log-rotation" >/dev/null 2>&1 || true
    if [[ $MODE == --audit-only ]]; then
      "${compose[@]}" --profile security-alerts down --remove-orphans \
        >/dev/null 2>&1
    else
      "${compose[@]}" down --remove-orphans >/dev/null 2>&1
    fi
    for volume in \
      "$STACK_ID-postgres" \
      "$STACK_ID-avatars" \
      "$STACK_ID-caddy-data" \
      "$STACK_ID-caddy-config" \
      "$STACK_ID-security-alert-evidence"; do
      label=$(docker volume inspect --format '{{ index .Labels "com.grumphya.ci.stack" }}' "$volume" 2>/dev/null)
      if [[ $label == "$STACK_ID" ]]; then
        docker volume rm "$volume" >/dev/null 2>&1
      fi
    done
  fi
  rm -rf -- "$TEMP_ROOT"
  exit "$status"
}

on_error() {
  local status=$? api_container db_container web_container
  if (( started == 1 )); then
    printf 'Production Compose smoke failed; isolated service state follows.\n' >&2
    "${compose[@]}" ps >&2 || true
    db_container=$("${compose[@]}" ps --quiet db 2>/dev/null || true)
    if [[ -n $db_container ]]; then
      printf 'Database container health details:\n' >&2
      docker inspect --format '{{json .State.Health}}' "$db_container" >&2 || true
    fi
    api_container=$("${compose[@]}" ps --quiet api 2>/dev/null || true)
    if [[ -n $api_container ]]; then
      printf 'API container health details:\n' >&2
      docker inspect --format '{{json .State.Health}}' "$api_container" >&2 || true
      printf 'API container logs:\n' >&2
      docker logs --tail=100 "$api_container" >&2 || true
    fi
    for service in security-monitor test-smtp; do
      container_id=$("${compose[@]}" ps --quiet "$service" 2>/dev/null || true)
      if [[ -n $container_id ]]; then
        printf '%s container logs:\n' "$service" >&2
        docker logs --tail=80 "$container_id" >&2 || true
      fi
    done
    web_container=$("${compose[@]}" ps --quiet web 2>/dev/null || true)
    if [[ -n $web_container ]]; then
      printf 'Web container health details:\n' >&2
      docker inspect --format '{{json .State.Health}}' "$web_container" >&2 || true
    fi
    printf 'Web container logs:\n' >&2
    "${compose[@]}" logs --no-color --tail=100 web >&2 || true
    printf 'Migration container logs:\n' >&2
    "${compose[@]}" logs --no-color --tail=100 migrate >&2 || true
    printf 'Proxy container logs:\n' >&2
    "${compose[@]}" logs --no-color --tail=100 proxy >&2 || true
  fi
  return "$status"
}

trap 'cleanup $?' EXIT
trap on_error ERR
started=1

assert_container_log_policy() {
  local service=$1 container_id
  container_id=$("${compose[@]}" ps --quiet "$service")
  [[ -n $container_id ]] || {
    printf 'Expected service %s to have a running container for log-policy inspection.\n' \
      "$service" >&2
    return 1
  }
  docker inspect --format '{{json .HostConfig.LogConfig}}' "$container_id" |
    node -e '
      const assert = require("node:assert/strict");
      let input = "";
      process.stdin.setEncoding("utf8");
      process.stdin.on("data", (chunk) => { input += chunk; });
      process.stdin.on("end", () => {
        const config = JSON.parse(input);
        assert.equal(config.Type, "local");
        assert.equal(config.Config["max-size"], "20m");
        assert.equal(config.Config["max-file"], "5");
      });
    '
}

"${compose[@]}" config --quiet
compose_services=(db migrate api web proxy)
if [[ $MODE == --audit-only ]]; then
  compose_services=(db migrate api)
fi
"${compose[@]}" up --detach --pull never --no-build --wait --wait-timeout 180 \
  "${compose_services[@]}"
if [[ $MODE == --audit-only ]]; then
  docker run --rm --pull never \
    --user 0:0 \
    --volume "$STACK_ID-security-alert-evidence:/evidence" \
    --entrypoint sh "grumphya-api:$DEPLOY_SHA" -ec \
    'chown node:node /evidence && chmod 0700 /evidence'
  "${compose[@]}" --profile security-alerts up --detach --pull never --no-build \
    --wait --wait-timeout 30 security-monitor test-smtp
  python3 "$REPO_ROOT/scripts/security/test_security_egress_observer_compose.py" \
    "$STACK_ID"
  host_event_container=$("${compose[@]}" ps --quiet security-monitor)
  host_event_ports=$(docker inspect --format '{{json .NetworkSettings.Ports}}' \
    "$host_event_container")
  node - "$host_event_ports" "$HOST_EVENT_UDP_PORT" <<'NODE'
const assert = require("node:assert/strict");
const ports = JSON.parse(process.argv[2]);
const expectedHostPort = process.argv[3];
assert.deepEqual(Object.keys(ports).filter((port) =>
  Array.isArray(ports[port]) && ports[port].length > 0,
), ["5515/udp"]);
assert.deepEqual(ports["5515/udp"], [
  { HostIp: "127.0.0.1", HostPort: expectedHostPort },
]);
NODE
  "${compose[@]}" exec --no-TTY test-smtp node -e '
    require("node:dns/promises").lookup("db").then(() => {
      console.error("An egress-only container resolved the backend database.");
      process.exitCode = 1;
    }).catch((error) => {
      if (error && typeof error === "object" && "code" in error &&
          error.code === "ENOTFOUND") return;
      console.error("Database isolation probe failed unexpectedly.");
      process.exitCode = 1;
    });
  '
fi
for service in db api; do
  assert_container_log_policy "$service"
done
if [[ $MODE != --audit-only ]]; then
  for service in web proxy; do
    assert_container_log_policy "$service"
  done
fi
"${compose[@]}" exec --no-TTY api node -e '
  const { Client } = require("./apps/api/node_modules/pg");
  const client = new Client({
    host: "db",
    port: 5432,
    database: process.env.PGDATABASE,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    ssl: false,
  });
  client.connect().then(() => {
    console.error("PostgreSQL unexpectedly accepted a plaintext connection.");
    process.exit(1);
  }).catch((error) => {
    if (error.code === "28000") process.exit(0);
    console.error("Plaintext PostgreSQL probe failed for an unexpected reason.");
    process.exit(1);
  });
'

SECURITY_EVENT_QUERY_CANARY="query-$STACK_ID"
SECURITY_EVENT_TOKEN_CANARY="token-$STACK_ID"
SECURITY_EVENT_REQUEST_ID_CANARY="request-$STACK_ID"
"${compose[@]}" exec --no-TTY \
  --env "SECURITY_EVENT_QUERY_CANARY=$SECURITY_EVENT_QUERY_CANARY" \
  --env "SECURITY_EVENT_TOKEN_CANARY=$SECURITY_EVENT_TOKEN_CANARY" \
  --env "SECURITY_EVENT_REQUEST_ID_CANARY=$SECURITY_EVENT_REQUEST_ID_CANARY" \
  api node -e '
    fetch(`https://127.0.0.1:3000/api/account/profile?canary=${encodeURIComponent(process.env.SECURITY_EVENT_QUERY_CANARY ?? "")}`, {
      headers: {
        authorization: `Bearer ${process.env.SECURITY_EVENT_TOKEN_CANARY ?? ""}`,
        "x-request-id": process.env.SECURITY_EVENT_REQUEST_ID_CANARY ?? "",
      },
      signal: AbortSignal.timeout(5000),
    }).then((response) => {
      if (response.status !== 401) process.exitCode = 1;
      return response.arrayBuffer();
    }).catch(() => {
      process.exitCode = 1;
    });
  '
api_container=$("${compose[@]}" ps --quiet api)
if docker logs "$api_container" 2>&1 | grep -Fq \
  'Scheduled data retention cleanup failed'; then
  printf '%s\n' 'API data retention SQL failed during isolated startup.' >&2
  docker logs --tail=40 "$api_container" >&2 || true
  exit 1
fi
docker logs "$api_container" 2>&1 | node -e '
  const assert = require("node:assert/strict");
  const [queryCanary, tokenCanary, requestIdCanary] = process.argv.slice(1);
  let logs = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => { logs += chunk; });
  process.stdin.on("end", () => {
    const eventLine = logs.split(/\r?\n/u).find((line) =>
      line.includes("\"type\":\"credential_rejected\"") &&
      line.includes("\"route\":\"/api/account/{resource}\""),
    );
    assert.ok(eventLine, "the API must emit a credential rejection event");
    assert.match(eventLine, /"requestId":"[0-9a-f-]{36}"/iu);
    assert.match(eventLine, /"statusCode":401/u);
    assert.ok(!eventLine.includes(queryCanary));
    assert.ok(!eventLine.includes(tokenCanary));
    assert.ok(!eventLine.includes(requestIdCanary));
  });
' "$SECURITY_EVENT_QUERY_CANARY" "$SECURITY_EVENT_TOKEN_CANARY" \
  "$SECURITY_EVENT_REQUEST_ID_CANARY"

POSTGRES_UNKNOWN_APPLICATION="synthetic-unexpected-app"
assert_security_alert_email() {
  local expected_rule=$1
  shift
  local value_mode=forbidden
  if [[ ${1:-} == --contains ]]; then
    value_mode=required
    shift
  fi
  local attempt=0
  while (( attempt < 15 )); do
    if "${compose[@]}" exec --no-TTY test-smtp cat \
      /tmp/security-alert-messages.eml 2>/dev/null | node -e '
        const expectedRule = process.argv[1];
        const valueMode = process.argv[2];
        const values = process.argv.slice(3);
        let mail = "";
        process.stdin.setEncoding("utf8");
        process.stdin.on("data", (chunk) => { mail += chunk; });
        process.stdin.on("end", () => {
          const decodedMessages = mail.split("---END MESSAGE---").map((message) => {
            const body = message.match(/Content-Transfer-Encoding: base64\r?\n\r?\n([A-Za-z0-9+/=\r\n]+)/u)?.[1] ?? "";
            return Buffer.from(body.replace(/\s/gu, ""), "base64").toString("utf8");
          });
          const matchingMessages = decodedMessages.filter((message) =>
            message.includes(expectedRule),
          );
          const valueMismatch = valueMode === "required"
            ? !values.every((value) =>
                matchingMessages.some((message) => message.includes(value)),
              )
            : values.some((value) =>
            matchingMessages.some((message) => message.includes(value)),
          );
          if (matchingMessages.length === 0 || valueMismatch) {
            process.exitCode = 1;
          }
        });
      ' "$expected_rule" "$value_mode" "$@"; then
      return 0
    fi
    sleep 1
    attempt=$((attempt + 1))
  done
  printf 'Expected SMTP alert contract for %s was not received.\n' \
    "$expected_rule" >&2
  return 1
}
if [[ $MODE == --audit-only ]]; then
  "${compose[@]}" exec --no-TTY --user node security-monitor \
    node --input-type=module - /run/grumphya-security-secrets/host_security_event_key \
    "$STACK_ID" "$DEPLOY_SHA" <<'NODE'
import { readFile } from "node:fs/promises";
import { createHmac, randomUUID } from "node:crypto";
import { createSocket } from "node:dgram";

const [keyPath, project, releaseSha] = process.argv.slice(2);
const encodedKey = (await readFile(keyPath, "utf8")).replace(/\r?\n$/u, "");
const key = Buffer.from(encodedKey, "base64url");
const evidenceByType = {
  egress_unexpected_destination: {
    ruleCode: "EGRESS_NEW_DESTINATION",
    project,
    service: "api",
    destinationAddress: "203.0.113.10",
    destinationPort: 443,
    protocol: "tcp",
    connectionCount: 1,
    outboundBytes: 1_000,
    byteMeasurement: "measured",
    evidenceTruncated: false,
    reason: "destination_not_allowlisted",
    policySha256: "a".repeat(64),
    windowSeconds: 30,
    releaseSha,
  },
  egress_volume_high: {
    ruleCode: "EGRESS_VOLUME_HIGH",
    project,
    service: "api",
    protocol: "tcp",
    destinationPort: 443,
    connectionCount: 1,
    outboundBytes: 1_000,
    byteMeasurement: "measured",
    reason: "service_volume_threshold_exceeded",
    policySha256: "a".repeat(64),
    windowSeconds: 30,
    thresholdBytes: 100,
    releaseSha,
  },
};
const socket = createSocket("udp4");
for (const [type, egressEvidence] of Object.entries(evidenceByType)) {
  const event = {
    type,
    severity: "high",
    result: "success",
    route: "/system/host",
    actorClass: "service",
    timestampUtc: new Date().toISOString(),
    requestId: randomUUID(),
    egressEvidence,
  };
  const payload = Buffer.from(JSON.stringify({
    event,
    signature: createHmac("sha256", key)
      .update(Buffer.from(JSON.stringify(event), "utf8"))
      .digest("hex"),
  }), "utf8");
  await new Promise((resolve, reject) => {
    socket.send(payload, 5515, "127.0.0.1", (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}
socket.close();
NODE
  assert_security_alert_email EGRESS_NEW_DESTINATION --contains \
    'Destino observado: 203.0.113.10:443 (TCP)' \
    "Proyecto y servicio: $STACK_ID/api"

  assert_security_alert_email EGRESS_VOLUME_HIGH "$STACK_ID"
  sleep 1

  evidence_list=$("${compose[@]}" exec --no-TTY --user node security-monitor \
    node "$SECURITY_ALERT_EVIDENCE_CLI" list)
  evidence_integrity=$("${compose[@]}" exec --no-TTY --user node security-monitor \
    node "$SECURITY_ALERT_EVIDENCE_CLI" verify)
  destination_alert_id=$(printf '%s' "$evidence_list" | node -e '
    const assert = require("node:assert/strict");
    let input = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { input += chunk; });
    process.stdin.on("end", () => {
      const alerts = JSON.parse(input);
      const alert = alerts.find((candidate) =>
        candidate.records.some((record) =>
          record.ruleCode === "EGRESS_NEW_DESTINATION" &&
          record.evidence.destinationIp === "203.0.113.10" &&
          record.evidence.service === "api",
        ),
      );
      assert.ok(alert, "the destination evidence must be persisted and queryable");
      assert.equal(alert.investigation[0].state, "pending");
      assert.ok(alert.notifications.some((entry) => entry.state === "submitted"));
      process.stdout.write(alert.alertId);
    });
  ')
  printf '%s' "$evidence_integrity" | node -e '
    const assert = require("node:assert/strict");
    let input = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { input += chunk; });
    process.stdin.on("end", () => assert.equal(JSON.parse(input).valid, true));
  '
  destination_alert=$("${compose[@]}" exec --no-TTY --user node security-monitor \
    node "$SECURITY_ALERT_EVIDENCE_CLI" show "$destination_alert_id")
  printf '%s' "$destination_alert" | node -e '
    const assert = require("node:assert/strict");
    let input = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { input += chunk; });
    process.stdin.on("end", () => {
      const alert = JSON.parse(input);
      assert.ok(alert.eventIds.length >= 1);
      assert.equal(alert.records[0].evidence.destinationIp, "203.0.113.10");
    });
  '
  "${compose[@]}" exec --no-TTY --user node security-monitor \
    node "$SECURITY_ALERT_EVIDENCE_CLI" update "$destination_alert_id" investigating \
    --classification no_sufficient_evidence --justification evidence_incomplete \
    >/dev/null
fi
assert_api_security_event() {
  local event_type=$1 attempt=0
  while (( attempt < 10 )); do
    if docker logs "$api_container" 2>&1 | node -e '
      const eventType = process.argv[1];
      let logs = "";
      process.stdin.setEncoding("utf8");
      process.stdin.on("data", (chunk) => { logs += chunk; });
      process.stdin.on("end", () => {
        const events = logs.split(/\r?\n/u).flatMap((line) => {
          try {
            const parsed = JSON.parse(line);
            return parsed && typeof parsed === "object" ? [parsed] : [];
          } catch {
            return [];
          }
        }).filter((event) => event.type === eventType);
        const event = events.at(-1);
        const expectedKeys = [
          "actorClass",
          "requestId",
          "result",
          "route",
          "severity",
          "timestampUtc",
          "type",
        ].sort();
        const eventKeys = event ? Object.keys(event).sort() : [];
        const databaseEvidence = event?.databaseEvidence;
        const databaseEvidenceKeys = databaseEvidence
          ? Object.keys(databaseEvidence).sort()
          : [];
        const isOriginEvidence =
          databaseEvidence?.type === "origin" &&
          event.type === "database_unexpected_session" &&
          JSON.stringify(databaseEvidenceKeys) ===
            JSON.stringify(["applicationClass", "roleClass", "type"]) &&
          ["approved", "unknown"].includes(databaseEvidence.applicationClass) &&
          ["runtime", "migration", "operator", "unknown"].includes(
            databaseEvidence.roleClass,
          );
        const isPrivilegeEvidence =
          databaseEvidence?.type === "privilege_change" &&
          event.type === "database_privilege_change" &&
          JSON.stringify(databaseEvidenceKeys) ===
            JSON.stringify(["actorClass", "operation", "type"]) &&
          ["runtime", "migration", "operator", "unknown"].includes(
            databaseEvidence.actorClass,
          ) &&
          ["grant", "revoke"].includes(databaseEvidence.operation);
        const hasTypedDatabaseEvidence =
          eventKeys.length === expectedKeys.length + 1 &&
          eventKeys.includes("databaseEvidence") &&
          JSON.stringify(eventKeys.filter((key) => key !== "databaseEvidence")) ===
            JSON.stringify(expectedKeys) &&
          (isOriginEvidence || isPrivilegeEvidence);
        if (
          !event ||
          (JSON.stringify(eventKeys) !== JSON.stringify(expectedKeys) &&
            !hasTypedDatabaseEvidence) ||
          event.route !== "/system/postgresql" ||
          event.actorClass !== "database" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(
            event.requestId,
          ) ||
            Number.isNaN(Date.parse(event.timestampUtc))) {
          process.exitCode = 1;
        }
      });
    ' "$event_type"; then
      return 0
    fi
    sleep 1
    attempt=$((attempt + 1))
  done
  printf 'Expected sanitized API security event %s was not observed.\n' "$event_type" >&2
  docker logs --tail=40 "$api_container" >&2 || true
  "${compose[@]}" exec --no-TTY db psql -U postgres -d grumphya_ci -Atc \
    "SELECT evtname || ':' || evtevent FROM pg_catalog.pg_event_trigger WHERE evtname LIKE 'grumphya_security_%'" >&2 || true
  return 1
}

"${compose[@]}" exec --no-TTY \
  --env "PGHOST=db" --env "PGPORT=5432" \
  --env "PGDATABASE=$POSTGRES_TEST_DATABASE" \
  --env "PGUSER=$POSTGRES_TEST_USER" \
  --env "PGPASSWORD=$POSTGRES_TEST_PASSWORD" \
  --env "PGAPPNAME=$POSTGRES_UNKNOWN_APPLICATION" \
  db psql -c 'SELECT 1' >/dev/null
assert_api_security_event database_unexpected_session
if [[ $MODE == --audit-only ]]; then
  assert_security_alert_email DATABASE_NEW_ORIGIN "$POSTGRES_UNKNOWN_APPLICATION"
fi

"${compose[@]}" exec --no-TTY db psql -U postgres -d grumphya_ci \
  -v ON_ERROR_STOP=1 \
  -c 'CREATE TABLE security_notification_probe (id integer)' \
  -c 'CREATE ROLE security_notification_probe NOLOGIN' \
  -c 'GRANT SELECT ON security_notification_probe TO security_notification_probe' \
  >/dev/null
assert_api_security_event database_privilege_change
if [[ $MODE == --audit-only ]]; then
  assert_security_alert_email DATABASE_PRIVILEGE_CHANGE security_notification_probe
  "${compose[@]}" exec --no-TTY api node -e '
    fetch("https://127.0.0.1:3000/api/health")
      .then((response) => {
        if (response.status !== 200) process.exitCode = 1;
      })
      .catch(() => { process.exitCode = 1; });
  '
fi

POSTGRES_ERROR_QUERY_CANARY="sql-$STACK_ID"
POSTGRES_BAD_PASSWORD_CANARY="bad-password-$STACK_ID"
"${compose[@]}" exec --no-TTY \
  --env "PGHOST=db" --env "PGPORT=5432" \
  --env "PGDATABASE=$POSTGRES_TEST_DATABASE" \
  --env "PGUSER=$POSTGRES_TEST_USER" \
  --env "PGPASSWORD=$POSTGRES_TEST_PASSWORD" \
  --env "POSTGRES_UNKNOWN_APPLICATION=$POSTGRES_UNKNOWN_APPLICATION" \
  api node -e '
    const { readFileSync } = require("node:fs");
    const { Client } = require("./apps/api/node_modules/pg");
    const client = new Client({
      host: "db",
      port: 5432,
      database: process.env.PGDATABASE,
      user: process.env.PGUSER,
      password: process.env.PGPASSWORD,
      application_name: process.env.POSTGRES_UNKNOWN_APPLICATION,
      ssl: {
        rejectUnauthorized: true,
        ca: readFileSync("/run/secrets/internal_tls_ca.crt"),
      },
    });
    client.connect().then(() => client.end()).catch((error) => {
      const failureCode =
        typeof error === "object" && error !== null &&
        "code" in error && typeof error.code === "string"
          ? error.code
          : "unknown";
      console.error(`Synthetic database connection failed: ${failureCode}`);
      process.exitCode = 1;
    });
  '
"${compose[@]}" exec --no-TTY \
  --env "PGHOST=db" --env "PGPORT=5432" \
  --env "PGDATABASE=$POSTGRES_TEST_DATABASE" \
  --env "PGUSER=$POSTGRES_TEST_USER" \
  --env "POSTGRES_BAD_PASSWORD_CANARY=$POSTGRES_BAD_PASSWORD_CANARY" \
  api node -e '
    const { readFileSync } = require("node:fs");
    const { Client } = require("./apps/api/node_modules/pg");
    const client = new Client({
      host: "db",
      port: 5432,
      database: process.env.PGDATABASE,
      user: process.env.PGUSER,
      password: process.env.POSTGRES_BAD_PASSWORD_CANARY,
      application_name: "synthetic-scram-failure",
      ssl: {
        rejectUnauthorized: true,
        ca: readFileSync("/run/secrets/internal_tls_ca.crt"),
      },
    });
    client.connect().then(async () => {
      await client.end();
      process.exitCode = 1;
    }).catch((error) => {
      const isAuthenticationFailure =
        typeof error === "object" && error !== null &&
        "code" in error && error.code === "28P01";
      if (!isAuthenticationFailure) process.exitCode = 1;
    });
  '
"${compose[@]}" exec --no-TTY db psql -U postgres -d grumphya_ci \
  -c "SELECT 1 / 0 /* $POSTGRES_ERROR_QUERY_CANARY */;" >/dev/null 2>&1 || true
db_container=$("${compose[@]}" ps --quiet db)
docker logs "$db_container" 2>&1 | node -e '
  const assert = require("node:assert/strict");
  const [sqlCanary, badPasswordCanary] = process.argv.slice(1);
  let logs = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => { logs += chunk; });
  process.stdin.on("end", () => {
    assert.match(logs, /postgres@grumphya_ci app=grumphya-migrate/u);
    assert.match(
      logs,
      /grumphya_runtime@grumphya_ci app=\[unknown\].*application_name=grumphya-api/u,
    );
    assert.match(
      logs,
      /grumphya_runtime@grumphya_ci app=\[unknown\].*application_name=synthetic-unexpected-app/u,
    );
    assert.match(logs, /password authentication failed for user "grumphya_runtime"/u);
    assert.match(logs, /client=[0-9a-f:.()]+/iu);
    assert.match(logs, /disconnection:/iu);
    assert.ok(!logs.includes(sqlCanary), "PostgreSQL must omit failed SQL text");
    assert.ok(!logs.includes(badPasswordCanary), "PostgreSQL must omit failed passwords");
  });
' "$POSTGRES_ERROR_QUERY_CANARY" "$POSTGRES_BAD_PASSWORD_CANARY"

if [[ $MODE != --audit-only ]]; then
assert_not_published() {
  local service=$1 container_id ports
  container_id=$("${compose[@]}" ps --quiet "$service")
  [[ -n $container_id ]] || {
    printf 'Expected service %s to have a running container.\n' "$service" >&2
    return 1
  }
  ports=$(docker inspect --format '{{json .NetworkSettings.Ports}}' "$container_id")
  node -e '
    const bindings = JSON.parse(process.argv[1]);
    const published = Object.values(bindings).some((value) => Array.isArray(value) && value.length > 0);
    if (published) process.exit(1);
  ' "$ports" || {
    printf 'Internal service %s unexpectedly publishes a host port.\n' "$service" >&2
    return 1
  }
}

assert_not_published api
assert_not_published db
assert_not_published web

assert_proxy_ports() {
  local container_id ports
  container_id=$("${compose[@]}" ps --quiet proxy)
  [[ -n $container_id ]] || {
    printf 'Expected the proxy service to have a running container.\n' >&2
    return 1
  }
  ports=$(docker inspect --format '{{json .NetworkSettings.Ports}}' "$container_id")
  node - "$ports" "$HTTP_PORT" "$HTTPS_PORT" <<'NODE'
const assert = require("node:assert/strict");
const ports = JSON.parse(process.argv[2]);
const expected = {
  "80/tcp": process.argv[3],
  "443/tcp": process.argv[4],
  "443/udp": process.argv[4],
};
const publishedPorts = Object.entries(ports)
  .filter(([, bindings]) => Array.isArray(bindings) && bindings.length > 0)
  .map(([containerPort]) => containerPort)
  .sort();
assert.deepEqual(publishedPorts, Object.keys(expected).sort());
for (const [containerPort, hostPort] of Object.entries(expected)) {
  assert.equal(ports[containerPort]?.length, 1);
  assert.equal(ports[containerPort][0].HostPort, hostPort);
  assert.equal(ports[containerPort][0].HostIp, "127.0.0.1");
}
NODE
}

assert_proxy_ports
[[ $("${compose[@]}" exec --no-TTY api node -p 'process.env.NODE_ENV') == production ]]

curl --insecure --fail --silent --show-error --retry 12 --retry-connrefused --retry-delay 2 \
  --dump-header "$TEMP_ROOT/public-headers.txt" \
  "https://localhost:$HTTPS_PORT/" -o "$TEMP_ROOT/home.html"
ACCESS_LOG_QUERY_CANARY="query-$STACK_ID"
ACCESS_LOG_COOKIE_CANARY="cookie-$STACK_ID"
ACCESS_LOG_IDEA_CANARY="idea-$STACK_ID"
curl --insecure --fail --silent --show-error \
  --cookie "session=$ACCESS_LOG_COOKIE_CANARY" \
  "https://localhost:$HTTPS_PORT/?q=$ACCESS_LOG_QUERY_CANARY&idea=$ACCESS_LOG_IDEA_CANARY" \
  -o /dev/null
web_container=$("${compose[@]}" ps --quiet web)
docker logs "$web_container" 2>&1 | node -e '
    const assert = require("node:assert/strict");
    let logs = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { logs += chunk; });
    process.stdin.on("end", () => {
      for (const canary of process.argv.slice(1)) {
        assert.ok(!logs.includes(canary), "Nginx logs must omit request data canaries");
      }
    });
  ' "$ACCESS_LOG_QUERY_CANARY" "$ACCESS_LOG_COOKIE_CANARY" "$ACCESS_LOG_IDEA_CANARY"
if [[ $MODE != --audit-only ]]; then
  LOG_ROTATION_CANARY="rotation-$STACK_ID"
  docker run --detach --name "$STACK_ID-log-rotation" \
    --log-driver local --log-opt max-size=20m --log-opt max-file=5 \
    --env "LOG_ROTATION_CANARY=$LOG_ROTATION_CANARY" \
    --entrypoint node "grumphya-api:$DEPLOY_SHA" -e '
    const chunk = Buffer.alloc(1024 * 1024, "x");
    for (let index = 0; index < 21; index += 1) {
      process.stdout.write(chunk);
      process.stdout.write("\n");
    }
    process.stdout.write(`${process.env.LOG_ROTATION_CANARY}\n`);
  ' >/dev/null
  [[ $(docker wait "$STACK_ID-log-rotation") == 0 ]]
  ROTATION_MAX_BYTES=$((22 * 1024 * 1024))
  docker logs "$STACK_ID-log-rotation" 2>&1 | node -e '
    const assert = require("node:assert/strict");
    const [canary, maximumBytes] = process.argv.slice(1);
    let logBytes = 0;
    let foundCanary = false;
    let carry = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      logBytes += Buffer.byteLength(chunk);
      const searchable = carry + chunk;
      foundCanary ||= searchable.includes(canary);
      carry = searchable.slice(-canary.length);
    });
    process.stdin.on("end", () => {
      assert.ok(foundCanary, "Docker logs must remain readable after rotation");
      assert.ok(logBytes < Number(maximumBytes), "rotated logs must stay within the configured cap");
    });
  ' "$LOG_ROTATION_CANARY" "$ROTATION_MAX_BYTES"
fi
for host in localhost www.localhost; do
  status=$(curl --silent --show-error --max-time 15 \
    --resolve "$host:$HTTP_PORT:127.0.0.1" \
    --dump-header "$TEMP_ROOT/$host-http-headers.txt" --output /dev/null \
    --write-out '%{http_code}' "http://$host:$HTTP_PORT/")
  [[ "$status" == 301 ]] || {
    printf 'HTTP %s root must redirect before following the canonical origin (got %s).\n' \
      "$host" "$status" >&2
    exit 1
  }
done
node - "$TEMP_ROOT/localhost-http-headers.txt" "$TEMP_ROOT/www.localhost-http-headers.txt" <<'NODE'
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
for (const path of process.argv.slice(2)) {
  const headers = readFileSync(path, "utf8");
  assert.match(headers, /^location:\s*https:\/\/localhost\/$/im);
  assert.match(
    headers,
    /^content-security-policy:\s*default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'\s*$/im,
  );
  assert.match(headers, /^cache-control:\s*no-store\s*$/im);
}
NODE
www_status=$(curl --insecure --silent --show-error --max-time 15 \
  --resolve "www.localhost:$HTTPS_PORT:127.0.0.1" \
  --dump-header "$TEMP_ROOT/www-headers.txt" --output /dev/null --write-out '%{http_code}' \
  "https://www.localhost:$HTTPS_PORT/")
[[ "$www_status" == 301 ]] || {
  printf 'www root must redirect before following the canonical origin (got %s).\n' "$www_status" >&2
  exit 1
}
node - "$TEMP_ROOT/www-headers.txt" <<'NODE'
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const headers = readFileSync(process.argv[2], "utf8");
assert.match(headers, /^location:\s*https:\/\/localhost\/$/im);
assert.match(
  headers,
  /^content-security-policy:\s*default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'\s*$/im,
);
assert.match(headers, /^cache-control:\s*no-store\s*$/im);
NODE
tls_version=$(node --input-type=module - "$HTTPS_PORT" <<'NODE'
import { connect } from "node:tls";

const port = Number(process.argv[2]);
const socket = connect(
  { host: "127.0.0.1", port, servername: "localhost", rejectUnauthorized: false },
  () => {
    process.stdout.write(socket.getProtocol() ?? "");
    socket.end();
  },
);
socket.setTimeout(5000, () => socket.destroy(new Error("TLS handshake timed out")));
socket.on("error", () => {
  process.stderr.write("TLS_HANDSHAKE_FAILED\n");
  process.exitCode = 1;
});
NODE
)
[[ $tls_version == TLSv1.2 || $tls_version == TLSv1.3 ]] || {
  printf 'Expected TLS 1.2 or 1.3 from the production proxy (got %s).\n' \
    "$tls_version" >&2
  exit 1
}
node - "$TEMP_ROOT/public-headers.txt" "$TEMP_ROOT/home.html" <<'NODE'
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const responseHeaders = readFileSync(process.argv[2], "utf8");
const homeHtml = readFileSync(process.argv[3], "utf8");
assert.doesNotMatch(responseHeaders, /^server:/im, "the public response must not disclose its server");
assert.match(homeHtml, /<link rel="canonical" href="https:\/\/grumphya\.com\/"/);
assert.match(
  responseHeaders,
  /^content-type:\s*text\/html(?:\s*;[^\r\n]*)?\s*$/im,
  "the root route must return HTML with the correct MIME type",
);
for (const header of [
  "strict-transport-security",
  "x-content-type-options",
  "x-frame-options",
  "referrer-policy",
  "cross-origin-opener-policy",
  "cross-origin-embedder-policy",
  "content-security-policy",
  "content-security-policy-report-only",
]) {
  assert.match(responseHeaders, new RegExp(`^${header}:`, "im"));
}
assert.match(responseHeaders, /^cross-origin-opener-policy:\s*same-origin\s*$/im);
assert.match(responseHeaders, /^cross-origin-embedder-policy:\s*require-corp\s*$/im);
assert.match(
  responseHeaders,
  /default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'nonce-([^']+)' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; font-src 'self'; connect-src 'self' https:\/\/desarrolloseguro\.org/i,
  "the blocking CSP must use a per-response nonce and restrict document, script, style, image, font and connection sources",
);
const cspNonce = responseHeaders.match(
  /^content-security-policy:\s*.*script-src 'nonce-([^']+)' 'strict-dynamic'/im,
)?.[1];
assert.ok(cspNonce, "the blocking CSP nonce must be present");
const scriptNonces = [
  ...homeHtml.matchAll(/<script\b[^>]*\bnonce="([^"]+)"[^>]*>/gi),
].map(([, nonce]) => nonce);
assert.ok(scriptNonces.length >= 2, "the HTML must nonce every executable script");
assert.ok(
  scriptNonces.every((nonce) => nonce === cspNonce),
  "every executable script must use the response CSP nonce",
);
const permissionsPolicy = responseHeaders.match(/^permissions-policy:\s*(.+)$/im)?.[1];
assert.ok(permissionsPolicy, "voice dictation Permissions-Policy must be present");
assert.match(permissionsPolicy, /microphone=\(self\)/);
assert.match(permissionsPolicy, /on-device-speech-recognition=\(self\)/);
NODE

for registration_path in /crear-cuenta /crear-cuenta/planes; do
  registration_name=${registration_path//\//-}
  registration_status=$(curl --insecure --silent --show-error \
    --dump-header "$TEMP_ROOT/${registration_name}.headers" \
    --output "$TEMP_ROOT/${registration_name}.html" \
    --write-out '%{http_code}' \
    "https://localhost:$HTTPS_PORT$registration_path")
  if [[ $registration_status != 200 ]]; then
    printf 'Registration route %s must return 200 without redirecting (got %s).\n' \
      "$registration_path" "$registration_status" >&2
    exit 1
  fi
done
node - "$TEMP_ROOT/-crear-cuenta.headers" "$TEMP_ROOT/-crear-cuenta.html" \
  "$TEMP_ROOT/-crear-cuenta-planes.headers" "$TEMP_ROOT/-crear-cuenta-planes.html" <<'NODE'
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
for (const path of [process.argv[2], process.argv[4]]) {
  const headers = readFileSync(path, "utf8");
  assert.match(headers, /^content-type:\s*text\/html(?:\s*;[^\r\n]*)?\s*$/im);
  assert.doesNotMatch(headers, /^location:/im, "registration routes must stay on the public origin");
}
assert.match(readFileSync(process.argv[3], "utf8"), /<div id="root"><\/div>/);
assert.match(
  readFileSync(process.argv[5], "utf8"),
  /Para crear tu cuenta, primero elige un plan/,
);
NODE

for legacy_path in /desarrollo-seguro /desarrollo-seguro/ /desarrollo-seguro/no-existe; do
  redirect_status=$(curl --insecure --silent --show-error \
    --dump-header "$TEMP_ROOT/development-security-redirect.headers" \
    --output /dev/null --write-out '%{http_code}' \
    "https://localhost:$HTTPS_PORT$legacy_path")
  if [[ $redirect_status != 308 ]]; then
    printf 'Legacy prototype path must redirect with 308 (got %s).\n' "$redirect_status" >&2
    exit 1
  fi
  node - "$TEMP_ROOT/development-security-redirect.headers" <<'NODE'
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const responseHeaders = readFileSync(process.argv[2], "utf8");
assert.match(responseHeaders, /^location:\s*https:\/\/desarrolloseguro\.org\/\s*$/im);
NODE
done

for legacy_path in /desarrollo-seguro /desarrollo-seguro/ /desarrollo-seguro/no-existe; do
  post_status=$(curl --insecure --silent --show-error \
    --request POST --data 'synthetic-post-body' \
    --dump-header "$TEMP_ROOT/legacy-post.headers" \
    --output /dev/null --write-out '%{http_code}' \
    "https://localhost:$HTTPS_PORT$legacy_path")
  if [[ $post_status != 405 ]]; then
    printf 'Legacy prototype POST must return 405 without redirecting (got %s).\n' "$post_status" >&2
    exit 1
  fi
  node - "$TEMP_ROOT/legacy-post.headers" <<'NODE'
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const headers = readFileSync(process.argv[2], "utf8");
assert.match(headers, /^allow:\s*GET, HEAD\s*$/im);
assert.doesNotMatch(headers, /^location:/im);
NODE
done

head_status=$(curl --insecure --silent --show-error --head \
  --dump-header "$TEMP_ROOT/legacy-head.headers" \
  --output /dev/null --write-out '%{http_code}' \
  "https://localhost:$HTTPS_PORT/desarrollo-seguro")
if [[ $head_status != 308 ]]; then
  printf 'Legacy prototype HEAD must redirect with 308 (got %s).\n' "$head_status" >&2
  exit 1
fi

neighbor_status=$(curl --insecure --silent --show-error \
  --dump-header "$TEMP_ROOT/legacy-neighbor.headers" \
  --output /dev/null --write-out '%{http_code}' \
  "https://localhost:$HTTPS_PORT/desarrollo-seguro-otro")
if [[ $neighbor_status == 308 ]]; then
  printf 'A route with a similar prefix must not redirect externally.\n' >&2
  exit 1
fi

curl --insecure --fail --silent --show-error \
  "https://localhost:$HTTPS_PORT/account" -o "$TEMP_ROOT/account.html"
node - "$TEMP_ROOT/account.html" <<'NODE'
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const accountHtml = readFileSync(process.argv[2], "utf8");
assert.match(accountHtml, /<div id="root"><\/div>/);
assert.doesNotMatch(accountHtml, /Antes de construirla,/);
assert.match(accountHtml, /<meta name="robots" content="noindex"/);
assert.doesNotMatch(accountHtml, /rel="canonical"|property="og:url"/);
NODE
curl --insecure --fail --silent --show-error \
  "https://localhost:$HTTPS_PORT/build.json" -o "$TEMP_ROOT/build.json"
node - "$DEPLOY_SHA" "$TEMP_ROOT/build.json" <<'NODE'
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const expectedRevision = process.argv[2];
const build = JSON.parse(readFileSync(process.argv[3], "utf8"));
assert.equal(build.revision, expectedRevision);
NODE

# Public health (through Caddy) exposes liveness and readiness only.
curl --insecure --fail --silent --show-error \
  "https://localhost:$HTTPS_PORT/api/health" -o "$TEMP_ROOT/health.json"
node - "$TEMP_ROOT/health.json" <<'NODE'
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const health = JSON.parse(readFileSync(process.argv[2], "utf8"));
assert.equal(health.status, "ok");
assert.equal(health.database, "ok");
NODE
# Diagnostic fields (revision, pgvector) are returned only to loopback callers,
# so they are read from inside the API container.
"${compose[@]}" exec --no-TTY api node -e '
  fetch("https://127.0.0.1:3000/api/health")
    .then(async (response) => {
      if (!response.ok) throw new Error("health");
      process.stdout.write(JSON.stringify(await response.json()));
    })
    .catch(() => { process.exitCode = 1; });
' > "$TEMP_ROOT/api-health.json"
node - "$DEPLOY_SHA" "$TEMP_ROOT/api-health.json" <<'NODE'
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const expectedRevision = process.argv[2];
const health = JSON.parse(readFileSync(process.argv[3], "utf8"));
assert.equal(health.status, "ok");
assert.equal(health.database, "ok");
assert.equal(health.revision, expectedRevision);
assert.match(health.pgvector, /^\d+\.\d+\.\d+$/);
NODE

"${compose[@]}" exec --no-TTY db psql -U postgres -d grumphya_ci \
  -c 'CREATE TABLE ci_persistence_probe (marker text PRIMARY KEY); INSERT INTO ci_persistence_probe VALUES ($$compose-smoke$$);' \
  >/dev/null
"${compose[@]}" exec --no-TTY --user node api sh -c \
  'printf "avatar-smoke\n" > "/workspace/var/avatars/$1"' sh "$STACK_ID.txt"

"${compose[@]}" up --detach --pull never --no-build --force-recreate --wait --wait-timeout 180 \
  db migrate api web proxy

[[ $("${compose[@]}" exec --no-TTY db psql -U postgres -d grumphya_ci -Atc \
  'SELECT marker FROM ci_persistence_probe') == compose-smoke ]]
[[ $("${compose[@]}" exec --no-TTY --user node api cat \
  "/workspace/var/avatars/$STACK_ID.txt") == avatar-smoke ]]
fi

"${compose[@]}" exec --no-TTY db psql -U postgres -d grumphya_ci <<'SQL'
CREATE ROLE grumphya_audit_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE grumphya_audit_writer LOGIN PASSWORD 'ci-fake-audit-writer-password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE grumphya_audit_retention LOGIN PASSWORD 'ci-fake-audit-retention-password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER SCHEMA audit OWNER TO grumphya_audit_owner;
ALTER TABLE audit.evidence OWNER TO grumphya_audit_owner;
ALTER TABLE audit.release_attestations OWNER TO grumphya_audit_owner;
ALTER FUNCTION audit.upsert_evidence(text, timestamptz, timestamptz, text, text, integer, text, jsonb, jsonb) OWNER TO grumphya_audit_owner;
REVOKE ALL ON SCHEMA audit FROM PUBLIC;
REVOKE ALL ON TABLE audit.evidence, audit.release_attestations FROM PUBLIC, grumphya_runtime, grumphya_audit_writer, grumphya_audit_retention;
REVOKE ALL ON FUNCTION audit.upsert_evidence(text, timestamptz, timestamptz, text, text, integer, text, jsonb, jsonb) FROM PUBLIC, grumphya_runtime, grumphya_audit_retention;
GRANT USAGE ON SCHEMA audit TO grumphya_runtime, grumphya_audit_writer, grumphya_audit_retention;
GRANT SELECT ON TABLE audit.evidence, audit.release_attestations TO grumphya_runtime;
GRANT INSERT, UPDATE ON TABLE audit.evidence, audit.release_attestations TO grumphya_audit_writer;
GRANT EXECUTE ON FUNCTION audit.upsert_evidence(text, timestamptz, timestamptz, text, text, integer, text, jsonb, jsonb) TO grumphya_audit_writer;
GRANT DELETE ON TABLE audit.evidence, audit.release_attestations TO grumphya_audit_retention;
SQL

writer_log="$TEMP_ROOT/audit-writer.log"
if ! "${compose[@]}" --profile audit-evidence run --rm --no-deps audit-writer >"$writer_log"; then
  printf 'Audit writer integration failed on the first run.\n' >&2
  cat "$writer_log" >&2
  exit 1
fi
if "${compose[@]}" --profile audit-evidence run --rm --no-deps audit-writer \
  >"$TEMP_ROOT/audit-writer-duplicate.log" 2>&1; then
  printf 'Audit writer integration accepted a duplicate release attestation.\n' >&2
  exit 1
fi
grep -Fq 'Duplicate audit release attestation.' "$TEMP_ROOT/audit-writer-duplicate.log"

"${compose[@]}" exec --no-TTY api sh -c \
  'set -eu
   while IFS= read -r setting || [ -n "$setting" ]; do
     case "$setting" in
       PGDATABASE=*) export PGDATABASE=${setting#*=} ;;
       PGUSER=*) export PGUSER=${setting#*=} ;;
       GRUMPHYA_DB_PASSWORD=*) export PGPASSWORD=${setting#*=} ;;
     esac
   done < /run/secrets/database_settings
   PGSSL_MODE=verify-full PGSSL_CA_FILE=/run/secrets/internal_tls_ca.crt \
     node --input-type=module' <<'NODE'
import { createPostgresPool } from "./apps/api/dist/infrastructure/database/postgres-pool.js";
const pool = createPostgresPool();
const result = await pool.query("SELECT count(*)::int AS count FROM audit.evidence");
if (result.rows[0].count !== 5) process.exit(1);
await pool.end();
NODE
[[ $("${compose[@]}" exec --no-TTY db psql -U postgres -d grumphya_ci -Atc \
  "SELECT count(*) FROM audit.release_attestations") == 1 ]]
[[ $("${compose[@]}" exec --no-TTY db psql -U postgres -d grumphya_ci -Atc \
  "SELECT has_table_privilege('grumphya_audit_writer', 'audit.evidence', 'SELECT')") == f ]]
[[ $("${compose[@]}" exec --no-TTY db psql -U postgres -d grumphya_ci -Atc \
  "SELECT has_table_privilege('grumphya_runtime', 'audit.evidence', 'SELECT')") == t ]]
[[ $("${compose[@]}" exec --no-TTY db psql -U postgres -d grumphya_ci -Atc \
  "SELECT has_function_privilege('grumphya_audit_writer', 'audit.upsert_evidence(text,timestamptz,timestamptz,text,text,integer,text,jsonb,jsonb)', 'EXECUTE')") == t ]]

if [[ $MODE != --audit-only ]]; then
  curl --insecure --fail --silent --show-error \
    "https://localhost:$HTTPS_PORT/api/health" -o "$TEMP_ROOT/health-after-recreate.json"
  node - "$DEPLOY_SHA" "$TEMP_ROOT/health-after-recreate.json" <<'NODE'
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const expectedRevision = process.argv[2];
const health = JSON.parse(readFileSync(process.argv[3], "utf8"));
assert.equal(health.status, "ok");
assert.equal(health.revision, expectedRevision);
NODE
fi

if [[ $MODE == --audit-only ]]; then
  printf 'Audit writer integration passed: TLS, root-only secret handoff, least-privilege roles, signed manifest, duplicate rejection, and API read access.\n'
else
  printf 'Production Compose smoke passed: HTTPS proxy, SPA, API, pgvector, production mode, internal ports, and persistence after recreation.\n'
fi

if [[ -n ${AUDIT_EVIDENCE_OUTPUT_PATH:-} ]]; then
  [[ $MODE == run ]] || {
    printf 'Audit evidence requires the full production Compose smoke.\n' >&2
    exit 1
  }
  node - "$AUDIT_EVIDENCE_OUTPUT_PATH" "$tls_version" <<'NODE'
const { writeFileSync } = require("node:fs");
const [outputPath, tlsVersion] = process.argv.slice(2);
writeFileSync(
  outputPath,
  `${JSON.stringify({
    tlsTransportVerified: ["TLSv1.2", "TLSv1.3"].includes(tlsVersion),
    securityHeadersVerified: true,
    networkSurfaceRestricted: true,
  })}\n`,
  { mode: 0o600 },
);
NODE
fi
