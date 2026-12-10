#!/bin/sh
set -eu

SETTINGS_FILE=/run/secrets/grumphya_env
if [ ! -r "$SETTINGS_FILE" ]; then
  echo "Required local development settings are missing or unreadable." >&2
  exit 1
fi

while IFS= read -r settings_line || [ -n "$settings_line" ]; do
  case "$settings_line" in
    PGDATABASE=*) APP_DATABASE=${settings_line#*=} ;;
    PGUSER=*) APP_USER=${settings_line#*=} ;;
    GRUMPHYA_DB_PASSWORD=*) APP_PASSWORD=${settings_line#*=} ;;
    POSTGRES_ADMIN_PASSWORD=*) ADMIN_PASSWORD=${settings_line#*=} ;;
  esac
done < "$SETTINGS_FILE"

if [ -z "${APP_DATABASE:-}" ] || [ -z "${APP_USER:-}" ] || \
  [ -z "${APP_PASSWORD:-}" ] || [ -z "${ADMIN_PASSWORD:-}" ]; then
  echo "Local development settings are missing required PostgreSQL values." >&2
  exit 1
fi
if [ "$APP_USER" = postgres ] || [ "$APP_DATABASE" = postgres ]; then
  echo "Local runtime role and database must not use the bootstrap account." >&2
  exit 1
fi

export POSTGRES_USER=postgres
export POSTGRES_DB="$APP_DATABASE"
export POSTGRES_PASSWORD="$ADMIN_PASSWORD"
export APP_PGDATABASE="$APP_DATABASE"
export APP_PGUSER="$APP_USER"
export APP_PG_PASSWORD="$APP_PASSWORD"
unset APP_DATABASE APP_USER APP_PASSWORD ADMIN_PASSWORD settings_line

exec docker-entrypoint.sh "$@"
