#!/usr/bin/env bash
set -euo pipefail

MODE=${1:-}
if [[ "$MODE" != quality && "$MODE" != e2e && "$MODE" != audit ]]; then
  echo "Usage: pnpm ci:verify <quality|e2e|audit>" >&2
  exit 2
fi

if [[ "$MODE" == quality ]]; then
  pnpm --filter @grumphya/api exec tsx scripts/prepare-test-database.ts
  export NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--no-experimental-webstorage"
  pnpm quality:check
  node scripts/security/test-audit-contract.mjs
  node scripts/release/test-release-manifest.mjs
  node scripts/ci/test-deploy-policy.mjs
  node scripts/security/test-security-evidence-integrity.mjs
  node apps/web/scripts/test-summarize-lighthouse.mjs
  node scripts/ci/test-deploy-workflow.mjs
  node scripts/ci/test-sonarqube-config.mjs
  node scripts/ci/test-pre-push-hook.mjs
  bash -n docker/vps-deploy.sh scripts/release/test-vps-deploy.sh
  bash scripts/release/test-vps-deploy.sh
elif [[ "$MODE" == e2e ]]; then
  pnpm test:e2e
else
  pnpm audit --audit-level moderate
  pnpm audit --prod --audit-level high
fi
