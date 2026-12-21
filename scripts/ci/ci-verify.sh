#!/usr/bin/env bash
set -euo pipefail

USAGE_MODES="<quality|quality-static|quality-tests|quality-build|e2e|audit>"
MODE=${1:-}
case "$MODE" in
  quality | quality-static | quality-tests | quality-build | e2e | audit) ;;
  *)
    echo "Usage: pnpm ci:verify $USAGE_MODES" >&2
    exit 2
    ;;
esac

export_test_node_options() {
  export NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--no-experimental-webstorage"
}

# Static checks first: they fail fast and do not need the test database.
run_quality_static() {
  export_test_node_options
  pnpm quality:static
}

# The database is prepared right before the tests that need it.
run_quality_tests() {
  pnpm --filter @grumphya/api exec tsx scripts/prepare-test-database.ts
  export_test_node_options
  pnpm test
}

run_quality_build() {
  export_test_node_options
  pnpm build
}

case "$MODE" in
  quality)
    # Each stage runs in its own subshell so NODE_OPTIONS does not leak between them.
    (run_quality_static)
    (run_quality_tests)
    (run_quality_build)
    ;;
  quality-static)
    run_quality_static
    ;;
  quality-tests)
    run_quality_tests
    ;;
  quality-build)
    run_quality_build
    ;;
  e2e)
    pnpm test:e2e
    ;;
  audit)
    pnpm audit --audit-level moderate
    pnpm audit --prod --audit-level high
    ;;
esac
