#!/usr/bin/env bash
# #151: warm a fresh Worker version before the preview Playwright run.
#
# On Workers Free (10 ms CPU) a new isolate's first request, and the first hit of each route, costs
# far more than 10 ms (docs/decisions/0003-workers-free-cpu.md). Cloudflare tolerates that only now
# and then per isolate, so a preview hit cold by Playwright fails random pages with error 1102.
# This loads each route the tests use, retrying while the answer is a 5xx or Cloudflare's 1102 page (it has
# none of the app's security headers). Best effort: it never fails the job; the tests decide.
#
# Usage: scripts/warm-preview.sh https://pr-123-techhub-dev.example.workers.dev
set -uo pipefail

base=${1:?usage: warm-preview.sh BASE_URL}
base=${base%/}
rounds=${WARM_ROUNDS:-3}
headers=()
if [[ -n "${CF_ACCESS_CLIENT_ID:-}" && -n "${CF_ACCESS_CLIENT_SECRET:-}" ]]; then
  headers=(-H "CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID" -H "CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET")
fi

fetch() { # prints "status app|cf" for one request
  curl -s -o /dev/null -D - --max-time 20 "${headers[@]}" "$base$1" \
    | awk 'NR==1{s=$2} tolower($1)=="x-content-type-options:"{a="app"} END{print s, (a?a:"cf")}'
}

paths=(/ /about /search /login /me /explore /calendar /calendar/2099-01 /pages /privacy /terms
  /guidelines /contact /sitemap.xml /robots.txt /me-not-a-session-route /e/no-such-event
  /events/hackathons /events/hackathons/in/atlantis /u/zz_no_such_user_zz)
# One real event, page and landing page from the sitemaps, so /e/[slug], /p/[handle] and the
# /events/* landing routes load (and fill their ISR cache) too.
sitemap=$(curl -s --max-time 20 "${headers[@]}" "$base/sitemaps/pages.xml" "$base/sitemaps/landing.xml"; for _ in 1 2; do
  idx=$(curl -s --max-time 20 "${headers[@]}" "$base/sitemap.xml") && [[ $idx == *"<loc>"* ]] && break; done
  for f in $(grep -oE '/sitemaps/[a-z0-9-]+\.xml' <<<"$idx" | head -3); do curl -s --max-time 20 "${headers[@]}" "$base$f"; done)
for p in $(grep -oE "<loc>[^<]+</loc>" <<<"$sitemap" | sed -E 's#<loc>https?://[^/]+##; s#</loc>##' | grep -E '^/(e|p|events)/' | sort -u -t/ -k2,2); do
  paths+=("$p")
done

failed=0
for p in "${paths[@]}"; do
  for ((i = 1; i <= rounds; i++)); do
    read -r status src <<<"$(fetch "$p")"
    [[ $src == app && ${status:-0} -lt 500 ]] && break
  done
  ((i > rounds)) && i=$rounds
  [[ $src == app && ${status:-0} -lt 500 ]] || failed=$((failed + 1))
  printf '%-40s %s %s (%d tries)\n' "$p" "${status:-000}" "$src" "$i"
done
echo "warm-preview: ${#paths[@]} paths, $failed still failing (5xx or no app headers)"
exit 0
