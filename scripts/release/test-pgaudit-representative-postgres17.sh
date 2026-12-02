#!/usr/bin/env bash
set -euo pipefail
umask 077

readonly IMAGE=grumphya-pgaudit-postgres17-poc:representative
readonly CONTAINER_NAME="grumphya-pgaudit-representative-$$"
readonly POSTGRES_PASSWORD=synthetic-pgaudit-postgres-password
readonly APP_PASSWORD=synthetic-pgaudit-app-password
readonly APP_ROLE=grumphya_poc_app
readonly AUDIT_ROLE=grumphya_poc_auditor
readonly PHASE_SECONDS=${PGAUDIT_PROFILE_PHASE_SECONDS:-900}
readonly BURST_SECONDS=${PGAUDIT_PROFILE_BURST_SECONDS:-60}
readonly NORMAL_SECONDS=${PGAUDIT_PROFILE_NORMAL_SECONDS:-$((PHASE_SECONDS - BURST_SECONDS))}
readonly NORMAL_RATE_TPS=${PGAUDIT_PROFILE_NORMAL_RATE_TPS:-0.1}
readonly BURST_RATE_TPS=${PGAUDIT_PROFILE_BURST_RATE_TPS:-0.666667}
readonly CLIENT_COUNT=${PGAUDIT_PROFILE_CLIENTS:-10}
readonly MIN_TRANSACTIONS=${PGAUDIT_PROFILE_MIN_TRANSACTIONS:-100}
readonly TEMP_DIRECTORY=$(mktemp -d)
readonly SQL_SCRIPT="$TEMP_DIRECTORY/workload.sql"
readonly LOG_DIRECTORY="$TEMP_DIRECTORY/logs"
readonly CONTROL_REPORT="$TEMP_DIRECTORY/control.report"
readonly AUDITED_REPORT="$TEMP_DIRECTORY/audited.report"
readonly POSTGRES_LOG="$TEMP_DIRECTORY/postgres.log"

if [[ ! $PHASE_SECONDS =~ ^[0-9]+$ ]] || (( PHASE_SECONDS < 30 || PHASE_SECONDS > 1800 )); then
  printf '%s\n' 'PGAUDIT_PROFILE_PHASE_SECONDS must be from 30 to 1800.' >&2
  exit 2
fi
if [[ ! $BURST_SECONDS =~ ^[0-9]+$ ]] || (( BURST_SECONDS < 1 || BURST_SECONDS >= PHASE_SECONDS )); then
  printf '%s\n' 'PGAUDIT_PROFILE_BURST_SECONDS must be positive and shorter than the phase.' >&2
  exit 2
fi
if [[ ! $NORMAL_SECONDS =~ ^[0-9]+$ ]] || (( NORMAL_SECONDS + BURST_SECONDS != PHASE_SECONDS )); then
  printf '%s\n' 'Normal and burst durations must sum to the phase duration.' >&2
  exit 2
fi
if [[ ! $CLIENT_COUNT =~ ^[0-9]+$ ]] || (( CLIENT_COUNT < 1 || CLIENT_COUNT > 25 )); then
  printf '%s\n' 'PGAUDIT_PROFILE_CLIENTS must be from 1 to 25.' >&2
  exit 2
fi
if [[ ! $MIN_TRANSACTIONS =~ ^[0-9]+$ ]] || (( MIN_TRANSACTIONS < 1 || MIN_TRANSACTIONS > 10000 )); then
  printf '%s\n' 'PGAUDIT_PROFILE_MIN_TRANSACTIONS must be from 1 to 10000.' >&2
  exit 2
fi
if [[ ! $NORMAL_RATE_TPS =~ ^[0-9]+([.][0-9]+)?$ ||
  ! $BURST_RATE_TPS =~ ^[0-9]+([.][0-9]+)?$ ]]; then
  printf '%s\n' 'pgbench rates must be positive decimal transactions per second.' >&2
  exit 2
fi
if ! awk -v normal="$NORMAL_RATE_TPS" -v burst="$BURST_RATE_TPS" \
  'BEGIN { exit !(normal > 0 && normal <= 100 && burst > 0 && burst <= 100) }'; then
  printf '%s\n' 'pgbench rates must be greater than 0 and at most 100 transactions/second.' >&2
  exit 2
fi

cleanup() {
  docker rm --force "$CONTAINER_NAME" >/dev/null 2>&1 || true
  docker image rm "$IMAGE" >/dev/null 2>&1 || true
  rm -rf "$TEMP_DIRECTORY"
}
trap cleanup EXIT

mkdir -p "$LOG_DIRECTORY"
docker build --file docker/postgres-pgaudit-poc.Dockerfile --tag "$IMAGE" .
docker run --detach \
  --name "$CONTAINER_NAME" \
  --tmpfs /var/lib/postgresql/data:rw,size=512m \
  --env POSTGRES_PASSWORD="$POSTGRES_PASSWORD" \
  "$IMAGE" \
  postgres \
  -c shared_preload_libraries=pgaudit \
  -c log_timezone=UTC \
  -c log_statement=none \
  -c log_min_duration_statement=-1 \
  -c log_min_error_statement=panic \
  -c log_parameter_max_length_on_error=0 \
  -c log_error_verbosity=terse \
  -c pgaudit.log=none \
  -c pgaudit.log_statement=off \
  -c pgaudit.log_parameter=off \
  -c pgaudit.log_rows=on \
  -c pgaudit.log_catalog=off

for attempt in $(seq 1 60); do
  if docker exec "$CONTAINER_NAME" pg_isready -U postgres >/dev/null 2>&1; then
    break
  fi
  if [[ $attempt -eq 60 ]]; then
    printf '%s\n' 'Representative pgAudit PostgreSQL did not become ready.' >&2
    exit 1
  fi
  sleep 1
done

docker exec --env PGPASSWORD="$POSTGRES_PASSWORD" -i "$CONTAINER_NAME" \
  psql -X -q -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1 <<SQL
CREATE EXTENSION pgaudit;
CREATE EXTENSION vector;
CREATE ROLE $APP_ROLE LOGIN PASSWORD '$APP_PASSWORD';
CREATE ROLE $AUDIT_ROLE NOLOGIN;
CREATE TABLE public.synthetic_users (
  id integer PRIMARY KEY,
  alias text NOT NULL
);
CREATE TABLE public.synthetic_sessions (
  id integer PRIMARY KEY,
  user_id integer NOT NULL REFERENCES public.synthetic_users(id),
  refreshed_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX synthetic_sessions_user_idx ON public.synthetic_sessions(user_id);
CREATE TABLE public.synthetic_ideas (
  id bigint PRIMARY KEY,
  user_id integer NOT NULL REFERENCES public.synthetic_users(id),
  title text NOT NULL,
  rejected boolean NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX synthetic_ideas_user_date_idx
  ON public.synthetic_ideas(user_id, created_at DESC);
CREATE TABLE public.synthetic_embeddings (
  idea_id bigint PRIMARY KEY REFERENCES public.synthetic_ideas(id),
  embedding vector(3) NOT NULL
);
CREATE TABLE public.synthetic_contact_messages (
  id bigint PRIMARY KEY,
  user_id integer NOT NULL REFERENCES public.synthetic_users(id),
  created_at timestamptz NOT NULL
);
INSERT INTO public.synthetic_users
  SELECT id, 'synthetic-user-' || id FROM generate_series(1, 500) AS id;
INSERT INTO public.synthetic_sessions
  SELECT id, id, now(), now() + interval '1 day'
  FROM generate_series(1, 500) AS id;
INSERT INTO public.synthetic_ideas
  SELECT id, ((id - 1) % 500) + 1, 'synthetic-rejected-idea', true,
         now() - (id % 30) * interval '1 day'
  FROM generate_series(1, 1000) AS id;
CREATE INDEX synthetic_embeddings_vector_idx
  ON public.synthetic_embeddings USING ivfflat (embedding vector_l2_ops)
  WITH (lists = 10);
INSERT INTO public.synthetic_embeddings
  SELECT id, ARRAY[
    (id % 101)::real / 100,
    ((id * 7) % 101)::real / 100,
    ((id * 13) % 101)::real / 100
  ]::vector
  FROM generate_series(1, 1000) AS id;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.synthetic_users, public.synthetic_sessions, public.synthetic_ideas,
     public.synthetic_embeddings, public.synthetic_contact_messages
  TO $APP_ROLE, $AUDIT_ROLE;
SQL

cat >"$SQL_SCRIPT" <<'SQL'
\set choice random(1, 100)
\set user_id random(1, 500)
\if :choice <= 50
SELECT id FROM public.synthetic_ideas
WHERE user_id = :user_id AND rejected
ORDER BY created_at DESC LIMIT 5;
\elif :choice <= 60
SELECT id FROM public.synthetic_sessions
WHERE user_id = :user_id AND expires_at > now() LIMIT 1;
\elif :choice <= 70
UPDATE public.synthetic_sessions SET refreshed_at = now()
WHERE id = :user_id;
\elif :choice <= 80
INSERT INTO public.synthetic_ideas(id, user_id, title, rejected, created_at)
VALUES (1000000000 + :client_id * 1000000 + random(1, 999999), :user_id,
        'synthetic-rejected-idea', true, now());
\elif :choice <= 90
SELECT idea_id FROM public.synthetic_embeddings
ORDER BY embedding <-> '[0.1, 0.2, 0.3]'::vector LIMIT 5;
\elif :choice <= 95
INSERT INTO public.synthetic_contact_messages(id, user_id, created_at)
VALUES (2000000000 + :client_id * 1000000 + random(1, 999999), :user_id, now());
\else
SELECT count(*) FROM public.synthetic_users;
\endif
SQL

docker cp "$SQL_SCRIPT" "$CONTAINER_NAME:/tmp/workload.sql"

run_phase() {
  local phase=$1
  local seconds=$2
  local rate=$3
  local report=$4
  docker exec --env PGPASSWORD="$APP_PASSWORD" "$CONTAINER_NAME" \
    pgbench -n -h 127.0.0.1 -U "$APP_ROLE" \
      --client="$CLIENT_COUNT" --jobs="$CLIENT_COUNT" --time="$seconds" \
      --rate="$rate" --log --log-prefix="/tmp/${phase}_${seconds}" \
      --exit-on-abort --failures-detailed --file=/tmp/workload.sql postgres \
      >>"$report"
  docker exec "$CONTAINER_NAME" sh -c \
    "mkdir -p /tmp/pgbench-results && cp /tmp/${phase}_${seconds}.* /tmp/pgbench-results/"
  docker cp "$CONTAINER_NAME:/tmp/pgbench-results/." "$LOG_DIRECTORY/"
}

printf 'Starting %s-second control phase (%s clients, normal rate %s tx/s, burst rate %s tx/s).\n' \
  "$PHASE_SECONDS" "$CLIENT_COUNT" "$NORMAL_RATE_TPS" "$BURST_RATE_TPS"
run_phase control "$NORMAL_SECONDS" "$NORMAL_RATE_TPS" "$CONTROL_REPORT"
run_phase control "$BURST_SECONDS" "$BURST_RATE_TPS" "$CONTROL_REPORT"

docker exec --env PGPASSWORD="$POSTGRES_PASSWORD" "$CONTAINER_NAME" \
  psql -X -q -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -c "ALTER SYSTEM SET pgaudit.role = '$AUDIT_ROLE'" \
  -c 'SELECT pg_reload_conf()' >/dev/null
configured_audit_role=$(docker exec --env PGPASSWORD="$POSTGRES_PASSWORD" \
  "$CONTAINER_NAME" psql -X -q -A -t -h 127.0.0.1 -U postgres -d postgres \
  -v ON_ERROR_STOP=1 -c 'SHOW pgaudit.role')
if [[ $configured_audit_role != "$AUDIT_ROLE" ]]; then
  printf '%s\n' 'The pgAudit object-audit role did not activate.' >&2
  exit 1
fi

printf 'Starting %s-second audited phase with the same workload profile.\n' "$PHASE_SECONDS"
run_phase audited "$NORMAL_SECONDS" "$NORMAL_RATE_TPS" "$AUDITED_REPORT"
run_phase audited "$BURST_SECONDS" "$BURST_RATE_TPS" "$AUDITED_REPORT"

docker logs "$CONTAINER_NAME" >"$POSTGRES_LOG" 2>&1

python3 - "$LOG_DIRECTORY" "$CONTROL_REPORT" "$AUDITED_REPORT" "$POSTGRES_LOG" "$MIN_TRANSACTIONS" <<'PY'
from pathlib import Path
import re
import statistics
import sys

log_directory, control_report, audited_report, postgres_log = map(Path, sys.argv[1:5])
minimum_transactions = int(sys.argv[5])
phase_values: dict[str, list[float]] = {"control": [], "audited": []}
phase_failures: dict[str, list[str]] = {"control": [], "audited": []}
for file_path in log_directory.rglob("*"):
    if not file_path.is_file():
        continue
    phase = "audited" if "audited_" in file_path.name else "control"
    for line in file_path.read_text(encoding="utf-8").splitlines():
        fields = line.split()
        if len(fields) < 6:
            raise SystemExit("Unexpected pgbench transaction log format.")
        latency = fields[2]
        if latency in {"failed", "skipped", "serialization", "deadlock"}:
            phase_failures[phase].append(latency)
            continue
        phase_values[phase].append(int(latency) / 1000)

def parse_report(path: Path) -> tuple[int, int]:
    text = path.read_text(encoding="utf-8")
    processed = re.findall(r"number of transactions actually processed: (\d+)", text)
    failures = re.findall(r"number of failed transactions: (\d+)", text)
    if len(processed) != 2 or len(failures) != 2:
        raise SystemExit(f"Incomplete pgbench summary in {path.name}.")
    return sum(map(int, processed)), sum(map(int, failures))

control_transactions, control_failures = parse_report(control_report)
audited_transactions, audited_failures = parse_report(audited_report)
if control_failures or audited_failures or phase_failures["control"] or phase_failures["audited"]:
    raise SystemExit("The representative pgAudit workload had failed transactions.")
if control_transactions != len(phase_values["control"]) or audited_transactions != len(phase_values["audited"]):
    raise SystemExit("pgbench summaries and transaction logs disagree.")
if min(control_transactions, audited_transactions) < minimum_transactions:
    raise SystemExit("A workload phase completed fewer than the configured minimum transactions.")

audit_text = postgres_log.read_text(encoding="utf-8", errors="replace")
if "SYNTHETIC_ROW_CANARY" in audit_text or "SYNTHETIC_SQL_CANARY" in audit_text:
    raise SystemExit("Synthetic canary value appeared in PostgreSQL logs.")
audit_lines = [line for line in audit_text.splitlines() if "AUDIT: OBJECT," in line and "TABLE,public.synthetic_" in line]
if not audit_lines:
    raise SystemExit("Audited workload produced no object audit entries.")
if any("public.synthetic_" not in line for line in audit_lines):
    raise SystemExit("An audit row escaped the synthetic schema boundary.")
if len(audit_lines) != audited_transactions:
    raise SystemExit("The audited statement count differs from completed transactions.")

def percentile(values: list[float], percentile_rank: float) -> float:
    ordered = sorted(values)
    index = max(0, min(len(ordered) - 1, round((len(ordered) - 1) * percentile_rank)))
    return ordered[index]

for phase in ("control", "audited"):
    values = phase_values[phase]
    print(
        f"{phase}: transactions={len(values)} p50_ms={percentile(values, .50):.3f} "
        f"p95_ms={percentile(values, .95):.3f} p99_ms={percentile(values, .99):.3f} "
        f"mean_ms={statistics.fmean(values):.3f} failures=0"
    )
audit_bytes = sum(len(line.encode("utf-8")) + 1 for line in audit_lines)
print(f"audited_operations={len(audit_lines)} audit_log_bytes={audit_bytes} bytes_per_operation={audit_bytes / len(audit_lines):.1f}")
operation_mix = {
    "history_reads": sum("READ,SELECT,TABLE,public.synthetic_ideas" in line for line in audit_lines),
    "auth_session_reads": sum("READ,SELECT,TABLE,public.synthetic_sessions" in line for line in audit_lines),
    "auth_session_writes": sum("WRITE,UPDATE,TABLE,public.synthetic_sessions" in line for line in audit_lines),
    "idea_writes": sum("WRITE,INSERT,TABLE,public.synthetic_ideas" in line for line in audit_lines),
    "embedding_similarity_reads": sum("READ,SELECT,TABLE,public.synthetic_embeddings" in line for line in audit_lines),
    "contact_writes": sum("WRITE,INSERT,TABLE,public.synthetic_contact_messages" in line for line in audit_lines),
    "admin_reads": sum("READ,SELECT,TABLE,public.synthetic_users" in line for line in audit_lines),
}
if sum(operation_mix.values()) != len(audit_lines):
    raise SystemExit("The observed pgAudit operations do not match the declared workload mix.")
print("Observed workload operations:")
for category, count in operation_mix.items():
    print(f"  {category}: {count} ({count / len(audit_lines) * 100:.1f}%)")
PY

docker exec --env PGPASSWORD="$POSTGRES_PASSWORD" "$CONTAINER_NAME" \
  psql -X -q -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -c 'ALTER SYSTEM RESET pgaudit.role' -c 'SELECT pg_reload_conf()' >/dev/null
configured_audit_role=$(docker exec --env PGPASSWORD="$POSTGRES_PASSWORD" \
  "$CONTAINER_NAME" psql -X -q -A -t -h 127.0.0.1 -U postgres -d postgres \
  -v ON_ERROR_STOP=1 -c 'SHOW pgaudit.role')
if [[ -n $configured_audit_role ]]; then
  printf '%s\n' 'Expected pgAudit object-audit role to be cleared after rollback.' >&2
  exit 1
fi
printf 'Two pgAudit phases completed: %s seconds each, %s concurrent clients.\n' \
  "$PHASE_SECONDS" "$CLIENT_COUNT"
