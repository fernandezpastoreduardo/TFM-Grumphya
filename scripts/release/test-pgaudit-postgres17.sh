#!/usr/bin/env bash
set -euo pipefail

readonly IMAGE=grumphya-pgaudit-postgres17-poc:local
readonly CONTAINER_NAME="grumphya-pgaudit-poc-$$"
readonly POSTGRES_PASSWORD=synthetic-pgaudit-postgres-password
readonly READER_PASSWORD=synthetic-pgaudit-reader-password
readonly SQL_CANARY=SYNTHETIC_PGAUDIT_SQL_CANARY
readonly ROW_CANARY=SYNTHETIC_PGAUDIT_ROW_CANARY
readonly READS_PER_PROFILE=${PGAUDIT_READS_PER_PROFILE:-100}
readonly MEASUREMENT_REPEATS=${PGAUDIT_MEASUREMENT_REPEATS:-20}
readonly ROW_COUNTS=(1 100 1000)
readonly SENSITIVE_RELATION_COUNT=5
readonly MAX_MEDIAN_LATENCY_OVERHEAD_PERCENT=10
readonly MAX_AUDIT_BYTES_PER_READ=200

if [[ ! $READS_PER_PROFILE =~ ^[1-9][0-9]{0,2}$ ]] ||
  (( READS_PER_PROFILE > 100 )); then
  printf '%s\n' 'PGAUDIT_READS_PER_PROFILE must be an integer from 1 to 100.' >&2
  exit 2
fi
if [[ ! $MEASUREMENT_REPEATS =~ ^[1-9][0-9]{0,2}$ ]] ||
  (( MEASUREMENT_REPEATS > 200 )); then
  printf '%s\n' 'PGAUDIT_MEASUREMENT_REPEATS must be an integer from 1 to 200.' >&2
  exit 2
fi

readonly EXPECTED_AUDIT_COUNT=$((READS_PER_PROFILE * ${#ROW_COUNTS[@]} * SENSITIVE_RELATION_COUNT * MEASUREMENT_REPEATS))
readonly MEASUREMENTS_FILE=$(mktemp)
readonly PERFORMANCE_FAILURE_FILE=$(mktemp)

cleanup() {
  docker rm --force "$CONTAINER_NAME" >/dev/null 2>&1 || true
  docker image rm "$IMAGE" >/dev/null 2>&1 || true
  rm -f "$MEASUREMENTS_FILE"
  rm -f "$PERFORMANCE_FAILURE_FILE"
}
trap cleanup EXIT

docker build \
  --file docker/postgres-pgaudit-poc.Dockerfile \
  --tag "$IMAGE" \
  .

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
  -c pgaudit.log_catalog=off \
  >/dev/null

for attempt in $(seq 1 60); do
  if docker exec "$CONTAINER_NAME" pg_isready -U postgres >/dev/null 2>&1; then
    break
  fi
  if [[ $attempt -eq 60 ]]; then
    printf '%s\n' 'PostgreSQL 17 POC did not become ready.' >&2
    exit 1
  fi
  sleep 1
done

docker exec --env PGPASSWORD="$POSTGRES_PASSWORD" -i "$CONTAINER_NAME" \
  psql -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1 <<SQL
CREATE EXTENSION pgaudit;
CREATE ROLE grumphya_poc_reader LOGIN PASSWORD '$READER_PASSWORD';
CREATE ROLE grumphya_poc_auditor NOLOGIN;
CREATE TABLE public.synthetic_control (id integer PRIMARY KEY, value text);
CREATE TABLE public.synthetic_users (id integer PRIMARY KEY, value text);
CREATE TABLE public.synthetic_contact_messages (id integer PRIMARY KEY, value text);
CREATE TABLE public.synthetic_sessions (id integer PRIMARY KEY, value text);
CREATE TABLE public.synthetic_ideas (id integer PRIMARY KEY, value text);
CREATE TABLE public.synthetic_embeddings (id integer PRIMARY KEY, value text);
INSERT INTO public.synthetic_control VALUES (1, '$ROW_CANARY');
INSERT INTO public.synthetic_users VALUES (1, '$ROW_CANARY');
INSERT INTO public.synthetic_contact_messages VALUES (1, '$ROW_CANARY');
INSERT INTO public.synthetic_sessions VALUES (1, '$ROW_CANARY');
INSERT INTO public.synthetic_ideas VALUES (1, '$ROW_CANARY');
INSERT INTO public.synthetic_embeddings VALUES (1, '$ROW_CANARY');
INSERT INTO public.synthetic_control
  SELECT ids.id, '$ROW_CANARY' FROM generate_series(2, 1000) AS ids(id);
INSERT INTO public.synthetic_users
  SELECT ids.id, '$ROW_CANARY' FROM generate_series(2, 1000) AS ids(id);
INSERT INTO public.synthetic_contact_messages
  SELECT ids.id, '$ROW_CANARY' FROM generate_series(2, 1000) AS ids(id);
INSERT INTO public.synthetic_sessions
  SELECT ids.id, '$ROW_CANARY' FROM generate_series(2, 1000) AS ids(id);
INSERT INTO public.synthetic_ideas
  SELECT ids.id, '$ROW_CANARY' FROM generate_series(2, 1000) AS ids(id);
INSERT INTO public.synthetic_embeddings
  SELECT ids.id, '$ROW_CANARY' FROM generate_series(2, 1000) AS ids(id);
GRANT SELECT ON public.synthetic_control, public.synthetic_users,
  public.synthetic_contact_messages, public.synthetic_sessions,
  public.synthetic_ideas, public.synthetic_embeddings TO grumphya_poc_reader;
GRANT SELECT ON public.synthetic_users, public.synthetic_contact_messages,
  public.synthetic_sessions, public.synthetic_ideas,
  public.synthetic_embeddings TO grumphya_poc_auditor;
ALTER SYSTEM SET pgaudit.role = 'grumphya_poc_auditor';
SELECT pg_reload_conf();
SQL

run_read_batch() {
  local phase=$1
  local repeat=$2
  local start_ns
  local end_ns
  local elapsed_ms
  local attempt
  local table_name
  local row_count
  local relation_repeat

  start_ns=$(python3 -c 'import time; print(time.monotonic_ns())')
  {
    for row_count in "${ROW_COUNTS[@]}"; do
      if [[ $phase == control ]]; then
        for relation_repeat in $(seq 1 "$SENSITIVE_RELATION_COUNT"); do
          for attempt in $(seq 1 "$READS_PER_PROFILE"); do
            printf "SELECT value FROM public.synthetic_control WHERE id <= %s /* %s */;\n" \
              "$row_count" "$SQL_CANARY"
          done
        done
      else
        for table_name in users contact_messages sessions ideas embeddings; do
          for attempt in $(seq 1 "$READS_PER_PROFILE"); do
            printf "SELECT value FROM public.synthetic_%s WHERE id <= %s /* %s */;\n" \
              "$table_name" "$row_count" "$SQL_CANARY"
          done
        done
      fi
    done
  } | docker exec --env PGPASSWORD="$READER_PASSWORD" -i "$CONTAINER_NAME" \
    psql -X -q -A -t -h 127.0.0.1 -U grumphya_poc_reader -d postgres \
      -v ON_ERROR_STOP=1 >/dev/null
  end_ns=$(python3 -c 'import time; print(time.monotonic_ns())')
  elapsed_ms=$(((end_ns - start_ns) / 1000000))
  printf '%s %s %s\n' "$phase" "$repeat" "$elapsed_ms"
  printf '%s %s %s\n' "$phase" "$repeat" "$elapsed_ms" >>"$MEASUREMENTS_FILE"
}

for repeat in $(seq 1 "$MEASUREMENT_REPEATS"); do
  if (( repeat % 2 == 1 )); then
    run_read_batch control "$repeat"
    run_read_batch audited "$repeat"
  else
    run_read_batch audited "$repeat"
    run_read_batch control "$repeat"
  fi
done

logs=$(docker logs "$CONTAINER_NAME" 2>&1)
audit_count=$(printf '%s\n' "$logs" | grep -Ec 'AUDIT: OBJECT,.*READ,SELECT,TABLE,public\.synthetic_(users|contact_messages|sessions|ideas|embeddings),' || true)
control_audit_count=$(printf '%s\n' "$logs" | grep -Ec 'AUDIT: OBJECT,.*public\.synthetic_control,' || true)
audit_bytes=$(printf '%s\n' "$logs" | grep -E 'AUDIT: OBJECT,.*READ,SELECT,TABLE,public\.synthetic_(users|contact_messages|sessions|ideas|embeddings),' | wc -c | tr -d ' ')
one_row_count=$(printf '%s\n' "$logs" | grep -Ec 'AUDIT: OBJECT,.*READ,SELECT,TABLE,public\.synthetic_(users|contact_messages|sessions|ideas|embeddings),.*,[[:space:]]*1$' || true)
one_hundred_row_count=$(printf '%s\n' "$logs" | grep -Ec 'AUDIT: OBJECT,.*READ,SELECT,TABLE,public\.synthetic_(users|contact_messages|sessions|ideas|embeddings),.*,[[:space:]]*100$' || true)
one_thousand_row_count=$(printf '%s\n' "$logs" | grep -Ec 'AUDIT: OBJECT,.*READ,SELECT,TABLE,public\.synthetic_(users|contact_messages|sessions|ideas|embeddings),.*,[[:space:]]*1000$' || true)
readonly EXPECTED_AUDIT_COUNT_PER_PROFILE=$((READS_PER_PROFILE * SENSITIVE_RELATION_COUNT * MEASUREMENT_REPEATS))

if [[ $audit_count -ne $EXPECTED_AUDIT_COUNT ]]; then
  printf 'Expected %s audited reads; observed %s.\n' \
    "$EXPECTED_AUDIT_COUNT" "$audit_count" >&2
  exit 1
fi
if [[ $control_audit_count -ne 0 ]]; then
  printf 'Non-allowlisted control reads produced %s audit entries.\n' \
    "$control_audit_count" >&2
  exit 1
fi
if [[ $one_row_count -ne $EXPECTED_AUDIT_COUNT_PER_PROFILE || \
  $one_hundred_row_count -ne $EXPECTED_AUDIT_COUNT_PER_PROFILE || \
  $one_thousand_row_count -ne $EXPECTED_AUDIT_COUNT_PER_PROFILE ]]; then
  printf 'Unexpected audited row profiles: 1=%s, 100=%s, 1000=%s; expected %s each.\n' \
    "$one_row_count" "$one_hundred_row_count" "$one_thousand_row_count" \
    "$EXPECTED_AUDIT_COUNT_PER_PROFILE" >&2
  exit 1
fi
if [[ $logs == *"$SQL_CANARY"* || $logs == *SYNTHETIC_ROW* ]]; then
  printf '%s\n' 'A SQL or row-value canary appeared in PostgreSQL logs.' >&2
  exit 1
fi
if ! printf '%s\n' "$logs" | grep -E 'AUDIT: OBJECT,.*READ,SELECT,TABLE,public\.synthetic_(users|contact_messages|sessions|ideas|embeddings),.*,[0-9]+$' >/dev/null; then
  printf '%s\n' 'Object audit entry did not include a row count.' >&2
  exit 1
fi

python3 - "$MEASUREMENTS_FILE" "$audit_bytes" "$EXPECTED_AUDIT_COUNT" \
  "$MEASUREMENT_REPEATS" "$MAX_MEDIAN_LATENCY_OVERHEAD_PERCENT" \
  "$MAX_AUDIT_BYTES_PER_READ" "$PERFORMANCE_FAILURE_FILE" <<'PY'
import statistics
import sys

measurements_path, audit_bytes, audit_count, repeats, max_overhead, max_bytes, failure_path = sys.argv[1:]
samples = {"control": [], "audited": []}
paired_overheads = {}
with open(measurements_path, encoding="utf-8") as measurements:
    for line in measurements:
        phase, repeat, elapsed = line.split()
        samples[phase].append(int(elapsed))
        paired_overheads.setdefault(repeat, {})[phase] = int(elapsed)

expected_repeats = int(repeats)
if any(len(values) != expected_repeats for values in samples.values()):
    raise SystemExit("Missing synthetic timing samples.")
if any(set(pair) != {"control", "audited"} for pair in paired_overheads.values()):
    raise SystemExit("Missing a control/audited timing pair.")

control_median = statistics.median(samples["control"])
audited_median = statistics.median(samples["audited"])
overhead_percent = statistics.median(
    (pair["audited"] - pair["control"]) / pair["control"] * 100
    for pair in paired_overheads.values()
)
bytes_per_read = int(audit_bytes) / int(audit_count)
print(
  "Measured medians per phase and paired overhead (1/100/1000 rows per query): "
    f"control={control_median}ms, audited={audited_median}ms, "
    f"paired_overhead={overhead_percent:.1f}%, audit={bytes_per_read:.1f} bytes/read."
)
failures = []
if overhead_percent > float(max_overhead):
    failures.append("Synthetic median latency overhead exceeds the pre-set limit.")
if bytes_per_read > float(max_bytes):
    failures.append("Synthetic log volume exceeds the pre-set per-read limit.")
if failures:
    with open(failure_path, "w", encoding="utf-8") as failure_file:
        failure_file.write("\n".join(failures) + "\n")
PY

printf 'pgAudit POC passed: PostgreSQL 17 object allowlist, %s synthetic reads, row counts, no SQL/value canaries, %s audit bytes across %s repetitions per phase.\n' \
  "$audit_count" "$audit_bytes" "$MEASUREMENT_REPEATS"

docker exec --env PGPASSWORD="$POSTGRES_PASSWORD" "$CONTAINER_NAME" \
  psql -X -q -A -t -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -c 'ALTER SYSTEM RESET pgaudit.role' \
  -c 'SELECT pg_reload_conf()' >/dev/null
configured_audit_mode=$(docker exec --env PGPASSWORD="$POSTGRES_PASSWORD" \
  "$CONTAINER_NAME" psql -X -q -A -t -h 127.0.0.1 -U postgres -d postgres \
  -v ON_ERROR_STOP=1 -c 'SHOW pgaudit.role')
if [[ -n $configured_audit_mode ]]; then
  printf 'Expected pgAudit object-audit role to be cleared after rollback; observed %s.\n' \
    "$configured_audit_mode" >&2
  exit 1
fi
printf 'SELECT value FROM public.synthetic_users WHERE id = 1;\n' |
  docker exec --env PGPASSWORD="$READER_PASSWORD" -i "$CONTAINER_NAME" \
    psql -X -q -A -t -h 127.0.0.1 -U grumphya_poc_reader -d postgres \
      -v ON_ERROR_STOP=1 >/dev/null
rollback_logs=$(docker logs "$CONTAINER_NAME" 2>&1)
rollback_audit_count=$(printf '%s\n' "$rollback_logs" | grep -Ec \
  'AUDIT: OBJECT,.*READ,SELECT,TABLE,public\.synthetic_(users|contact_messages|sessions|ideas|embeddings),' || true)
if [[ $rollback_audit_count -ne $audit_count ]]; then
  printf 'Disabling pgAudit changed read-audit count from %s to %s.\n' \
    "$audit_count" "$rollback_audit_count" >&2
  exit 1
fi
printf '%s\n' \
  'pgAudit rollback passed: PostgreSQL cleared pgaudit.role, reloaded config, served a sensitive-table query, and emitted no additional object-audit event.'
if [[ -s $PERFORMANCE_FAILURE_FILE ]]; then
  cat "$PERFORMANCE_FAILURE_FILE" >&2
  exit 1
fi
