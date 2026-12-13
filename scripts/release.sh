#!/usr/bin/env bash
# Tag the tip of main as vX.Y.Z and push the tag. Pushing the tag starts .github/workflows/deploy.yml,
# which waits for the lead's approval on the `production` environment, migrates prod, deploys the
# Worker and creates the GitHub Release. Runbook: docs/runbooks/release.md.
set -euo pipefail

version=${1:-}
die() { echo "release: $*" >&2; exit 1; }

[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "usage: make release VERSION=X.Y.Z (no leading v)"
tag="v$version"

[[ $(git rev-parse --abbrev-ref HEAD) == main ]] || die "check out main first"
[[ -z $(git status --porcelain) ]] || die "working tree not clean"
git fetch -q --tags origin main
[[ $(git rev-parse HEAD) == $(git rev-parse origin/main) ]] || die "local main differs from origin/main: git pull first"
if git rev-parse -q --verify "refs/tags/$tag" >/dev/null; then
  die "$tag already exists. Tags are never moved or reused: pick the next version"
fi
if grep -q 'TODO_PROD_' wrangler.jsonc; then
  die "env.prod KV/D1 ids are still TODO (docs/setup-accounts.md section 8)"
fi

last=$(git describe --tags --abbrev=0 --match 'v*' 2>/dev/null || true)
echo "Last release: ${last:-none}"
echo "Changes going to production:"
if [[ -n $last ]]; then git log --oneline "$last..HEAD"; else git log --oneline -40; fi
echo "Migrations included:"
if [[ -n $last ]]; then
  git diff --name-only "$last..HEAD" -- supabase/migrations
else
  ls supabase/migrations
fi

read -r -p "Tag $(git rev-parse --short HEAD) as $tag and deploy to production? [y/N] " ok
[[ $ok == y ]] || die "cancelled"

git tag -a "$tag" -m "$tag"
git push origin "$tag"
echo "Pushed $tag. Approve the 'production' deployment: Actions > Deploy > $tag > Review deployments."
