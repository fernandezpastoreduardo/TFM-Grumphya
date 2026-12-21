#!/usr/bin/env bash
# Fast policy checks that CI runs as part of quality:static. Kept in one place so the
# local quality gate (pnpm quality:static) runs the same checks as CI.
set -euo pipefail

node scripts/security/test-container-security-policy.mjs
node scripts/security/test-audit-contract.mjs
node scripts/release/test-release-manifest.mjs
node scripts/ci/test-deploy-policy.mjs
node scripts/security/test-security-evidence-integrity.mjs
node apps/web/scripts/test-summarize-lighthouse.mjs
node scripts/ci/test-deploy-workflow.mjs
node scripts/ci/test-sonarqube-config.mjs
node scripts/ci/test-pre-push-hook.mjs
node scripts/ci/test-ci-local.mjs
bash -n docker/vps-deploy.sh scripts/release/test-vps-deploy.sh
bash scripts/release/test-vps-deploy.sh
