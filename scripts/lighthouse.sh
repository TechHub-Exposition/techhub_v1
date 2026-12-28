#!/usr/bin/env bash
# NFR-PERF-7 / NFR-SEO-5: Lighthouse CI against a deployed preview. Budgets live in lighthouserc.cjs.
#
# Picks the pages to test the same way e2e/crawlable-html.spec.ts and warm-preview.sh do: `/`, one
# event from the home page, one landing page and one /p/ page from the sitemaps. A page type with no
# example on this environment is skipped with a notice. A budget miss fails the script (exit != 0).
#
# Usage: scripts/lighthouse.sh https://pr-123-techhub-dev.example.workers.dev
set -euo pipefail

base=${1:?usage: lighthouse.sh BASE_URL}
base=${base%/}

# Workers Free answers 503 (1102) now and then on a cold isolate (#151): retry, or one transient
# error would silently drop a page type from the run.
get() { curl -fsS --max-time 30 --retry 4 --retry-all-errors --retry-delay 3 "$1"; }

# First path in a sitemap that matches a regex (sitemap <loc>s hold the production host: drop it).
first_in_sitemap() { # $1 = sitemap name, $2 = path regex
  get "$base/sitemaps/$1" \
    | grep -oE '<loc>[^<]+</loc>' \
    | sed -E 's#<loc>https?://[^/]+##; s#</loc>##' \
    | grep -E "$2" | head -1 || true
}

urls=("$base/")

event=$(get "$base/" | grep -oE 'href="/e/[a-z0-9-]+"' | head -1 | sed -E 's#href="##; s#"$##' || true)
landing=$(first_in_sitemap landing.xml '^/events/')
page=$(first_in_sitemap pages.xml '^/p/')

for found in "event:$event" "landing:$landing" "page:$page"; do
  kind=${found%%:*}
  path=${found#*:}
  if [[ -n $path ]]; then
    urls+=("$base$path")
  else
    echo "::notice::lighthouse: no $kind page found on this environment, skipped"
  fi
done

args=()
for u in "${urls[@]}"; do args+=(--url="$u"); done
printf 'lighthouse: %s\n' "${urls[@]}"

# Load each tested page once first, so the first measured load doesn't pay for a cold route or an
# empty ISR cache. warm-preview.sh can't do it: its event comes from the sitemap, not the home page.
# Best effort: a page that stays down is reported by Lighthouse itself.
for u in "${urls[@]}"; do
  get "$u" >/dev/null || echo "::notice::lighthouse: warm-up failed for $u"
done

rm -rf .lighthouseci
pnpm exec lhci collect --config=lighthouserc.cjs "${args[@]}"
pnpm exec lhci assert --config=lighthouserc.cjs
