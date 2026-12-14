#!/usr/bin/env bash
# Start a production release from the terminal: the same as Actions > Release > Run workflow.
# The Release workflow checks staging, works out the version, waits for the lead's approval on the
# `production` environment, backs up prod, migrates, deploys, then tags and writes the release
# notes. Runbook: docs/runbooks/release.md. Needs the GitHub CLI (`gh auth login`).
set -euo pipefail

bump=${1:-}
case "$bump" in
  patch|minor|major) ;;
  *) echo "usage: make release BUMP=patch|minor|major" >&2; exit 1 ;;
esac
command -v gh >/dev/null || { echo "release: install the GitHub CLI (gh) or use Actions > Release." >&2; exit 1; }

gh workflow run release.yml --ref main -f bump="$bump"
echo "Started Release ($bump) on main. Watch it, then approve 'production':"
echo "  gh run watch \$(gh run list --workflow release.yml --limit 1 --json databaseId --jq '.[0].databaseId')"
