#!/usr/bin/env bash
# Print the next release version (X.Y.Z, no leading v) for a bump of patch, minor or major,
# from the highest vX.Y.Z tag in the repo. With no tag yet the base is 0.0.0, so the first
# `minor` release is 0.1.0. Used by .github/workflows/release.yml (docs/runbooks/release.md).
set -euo pipefail

bump=${1:-}
case "$bump" in patch|minor|major) ;; *) echo "usage: release-version.sh patch|minor|major" >&2; exit 1 ;; esac

last=$(git tag --list 'v*' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -n 1 || true)
IFS=. read -r major minor patch <<<"${last:-v0.0.0}"
major=${major#v}
case "$bump" in
  major) major=$((major + 1)); minor=0; patch=0 ;;
  minor) minor=$((minor + 1)); patch=0 ;;
  patch) patch=$((patch + 1)) ;;
esac
next="$major.$minor.$patch"
if git rev-parse -q --verify "refs/tags/v$next" >/dev/null; then
  echo "release-version: v$next already exists" >&2; exit 1
fi
echo "$next"
