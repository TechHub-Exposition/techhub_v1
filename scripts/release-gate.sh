#!/usr/bin/env bash
# Refuse a production release unless this exact commit of main passed staging:
#   - workflow "CI" (lint, typecheck, unit, pgTAP, gitleaks) succeeded on a push to main,
#   - workflow "Deploy staging" (migrations to techhub-dev) succeeded on a push to main,
#   - Cloudflare's "Workers Builds: techhub-dev" check (the staging Worker build and deploy) succeeded.
# Used by .github/workflows/release.yml. Needs GH_TOKEN with actions:read and checks:read.
# Usage: scripts/release-gate.sh OWNER/REPO SHA
set -euo pipefail

repo=${1:?usage: release-gate.sh OWNER/REPO SHA}
sha=${2:?usage: release-gate.sh OWNER/REPO SHA}
fail=0

run_ok() { # workflow name -> 0 if a push run on main for $sha concluded success
  local name=$1 conclusion
  conclusion=$(gh api "repos/$repo/actions/runs?head_sha=$sha&event=push&branch=main&per_page=100" \
    --jq "[.workflow_runs[] | select(.name == \"$name\")] | sort_by(.run_attempt) | last | .conclusion // \"missing\"")
  echo "  $name: $conclusion"
  [[ $conclusion == success ]]
}

echo "Staging checks for $sha:"
run_ok "CI" || fail=1
run_ok "Deploy staging" || fail=1

workers=$(gh api "repos/$repo/commits/$sha/check-runs?check_name=Workers%20Builds:%20techhub-dev&per_page=100" \
  --jq '[.check_runs[]] | sort_by(.completed_at) | last | .conclusion // "missing"')
echo "  Workers Builds: techhub-dev: $workers"
[[ $workers == success ]] || fail=1

if (( fail )); then
  echo "::error::$sha has not passed staging. Wait for CI, Deploy staging and the Cloudflare staging build on main, or fix them, then run Release again."
  exit 1
fi
echo "Staging passed."
