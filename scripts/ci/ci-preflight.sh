#!/usr/bin/env bash
set -euo pipefail

node scripts/security/test-container-security-policy.mjs
node scripts/security/test-internal-tls.mjs
node scripts/ci/test-ci-local.mjs
