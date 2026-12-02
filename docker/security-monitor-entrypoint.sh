#!/bin/sh
set -eu

readonly SOURCE_SECRET_DIRECTORY=/run/secrets
readonly RUNTIME_SECRET_DIRECTORY=/run/grumphya-security-secrets
readonly EVIDENCE_DIRECTORY=/var/lib/grumphya-security-alerts
readonly REQUIRED_SECRET_FILES="mail_settings security_alert_settings host_security_event_key"
startup_stage=secret_validation

report_startup_failure() {
  startup_status=$1
  if [ "$startup_status" -ne 0 ]; then
    printf 'SECURITY_MONITOR_ENTRYPOINT_FAILED stage=%s\n' "$startup_stage" >&2
  fi
}

trap 'report_startup_failure "$?"' EXIT

fail_startup() {
  printf '%s\n' 'Security monitor secret setup failed.' >&2
  exit 1
}

for secret_name in $REQUIRED_SECRET_FILES; do
  secret_path="$SOURCE_SECRET_DIRECTORY/$secret_name"
  if [ ! -f "$secret_path" ] || [ -L "$secret_path" ] || [ ! -r "$secret_path" ]; then
    fail_startup
  fi
done

startup_stage=evidence_directory_setup
if [ -L "$EVIDENCE_DIRECTORY" ]; then
  fail_startup
fi
mkdir -p "$EVIDENCE_DIRECTORY"
chown node:node "$EVIDENCE_DIRECTORY"
# Persistent volumes are node-owned on restarts; set their mode as the owner.
setpriv --reuid=node --regid=node --init-groups \
  chmod 0700 "$EVIDENCE_DIRECTORY"

startup_stage=runtime_secret_directory_setup
mkdir -p "$RUNTIME_SECRET_DIRECTORY"

startup_stage=secret_installation
for secret_name in $REQUIRED_SECRET_FILES; do
  install -m 0400 \
    "$SOURCE_SECRET_DIRECTORY/$secret_name" \
    "$RUNTIME_SECRET_DIRECTORY/$secret_name"
  chown node:node "$RUNTIME_SECRET_DIRECTORY/$secret_name"
done
chown node:node "$RUNTIME_SECRET_DIRECTORY"

export MAIL_SETTINGS_FILE="$RUNTIME_SECRET_DIRECTORY/mail_settings"
export SECURITY_ALERT_SETTINGS_FILE="$RUNTIME_SECRET_DIRECTORY/security_alert_settings"
export SECURITY_HOST_EVENT_HMAC_KEY_FILE="$RUNTIME_SECRET_DIRECTORY/host_security_event_key"
export SECURITY_ALERT_EVIDENCE_DIRECTORY="$EVIDENCE_DIRECTORY"

startup_stage=privilege_drop
exec setpriv \
  --bounding-set=-all \
  --inh-caps=-all \
  --ambient-caps=-all \
  --reuid=node \
  --regid=node \
  --init-groups \
  "$@"
