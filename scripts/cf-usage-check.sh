#!/usr/bin/env bash
# NFR-COST-4: alert at 70% of the Workers Free daily request quota and on CPU-limit errors.
#
# Cloudflare's Free-plan notifications have no request-count threshold and no alert on CPU-limit
# errors (only a weekly summary and a "CPU above your 7-day average" report), so we poll the
# GraphQL Analytics API instead. Read-only: the token needs Account > Account Analytics > Read.
#
# Env:
#   CF_ANALYTICS_TOKEN   API token, Account Analytics: Read, this account only   (required)
#   CF_ACCOUNT_ID        Cloudflare account id                                    (required)
#   QUOTA_DAILY          daily request quota              (default 100000, Workers Free)
#   QUOTA_ALERT_PCT      alert threshold, % of the quota  (default 70; 0 forces a test alert)
#   CPU_LOOKBACK_MIN     window for CPU-limit errors      (default 200: the 3-hourly schedule + slack)
#
# The quota is per account and resets at 00:00 UTC, so requests are summed over every Worker
# (techhub, techhub-dev, previews) since midnight UTC. Analytics are sampled: counts are estimates.
#
# Prints a Markdown report on stdout. In GitHub Actions it also writes `alert` (none|quota|cpu|
# quota,cpu), `pct` and `report` (a file path) to $GITHUB_OUTPUT. Exits non-zero only when the
# check itself fails (bad token, API error), never because an alert fired.
set -euo pipefail

: "${CF_ANALYTICS_TOKEN:?set CF_ANALYTICS_TOKEN (Account Analytics: Read)}"
: "${CF_ACCOUNT_ID:?set CF_ACCOUNT_ID}"
quota=${QUOTA_DAILY:-100000}
alert_pct=${QUOTA_ALERT_PCT:-70}
lookback=${CPU_LOOKBACK_MIN:-200}

now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
day_start=$(date -u +%Y-%m-%dT00:00:00Z)
since=$(date -u -d "-${lookback} minutes" +%Y-%m-%dT%H:%M:%SZ)

# Variable types follow Cloudflare's own Workers example (developers.cloudflare.com/analytics/
# graphql-api/tutorials/querying-workers-metrics/).
query='query ($account: string, $dayStart: string, $since: string, $now: string) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      today: workersInvocationsAdaptive(
        limit: 10000
        filter: { datetime_geq: $dayStart, datetime_leq: $now }
      ) { sum { requests } dimensions { scriptName } }
      recent: workersInvocationsAdaptive(
        limit: 10000
        filter: { datetime_geq: $since, datetime_leq: $now }
      ) { sum { requests } dimensions { scriptName status } }
    }
  }
}'

payload=$(jq -n --arg q "$query" --arg account "$CF_ACCOUNT_ID" --arg dayStart "$day_start" \
  --arg since "$since" --arg now "$now" \
  '{query: $q, variables: {account: $account, dayStart: $dayStart, since: $since, now: $now}}')

resp=$(curl -sS --fail-with-body --max-time 30 https://api.cloudflare.com/client/v4/graphql \
  -H "Authorization: Bearer $CF_ANALYTICS_TOKEN" -H "Content-Type: application/json" \
  --data "$payload") || { echo "cf-usage-check: request failed: $resp" >&2; exit 1; }

if [[ $(jq '(.errors // []) | length' <<<"$resp") -gt 0 ]]; then
  echo "cf-usage-check: GraphQL error: $(jq -c .errors <<<"$resp")" >&2; exit 1
fi
acct=$(jq -c '.data.viewer.accounts[0] // empty' <<<"$resp")
[[ -n "$acct" ]] || { echo "cf-usage-check: account not visible to this token" >&2; exit 1; }

used=$(jq '[.today[].sum.requests] | add // 0' <<<"$acct")
pct=$(( used * 100 / quota ))
per_script=$(jq -r '.today | group_by(.dimensions.scriptName)
  | map({s: .[0].dimensions.scriptName, n: (map(.sum.requests) | add)}) | sort_by(-.n)[]
  | "| `\(.s)` | \(.n) |"' <<<"$acct")
cpu_rows=$(jq -r '.recent[] | select(.dimensions.status | test("^exceeded"; "i"))
  | "| `\(.dimensions.scriptName)` | `\(.dimensions.status)` | \(.sum.requests) |"' <<<"$acct")
cpu_total=$(jq '[.recent[] | select(.dimensions.status | test("^exceeded"; "i")) | .sum.requests]
  | add // 0' <<<"$acct")

alerts=()
(( pct >= alert_pct )) && alerts+=(quota)
(( cpu_total > 0 )) && alerts+=(cpu)
alert=$(IFS=,; echo "${alerts[*]:-none}")

report=$(cat <<EOF
**Workers requests today (UTC):** ${used} of ${quota} (${pct}%; alert at ${alert_pct}%). Resets 00:00 UTC (05:30 Asia/Colombo).

| Worker | Requests since 00:00 UTC |
|---|---|
${per_script:-| (none) | 0 |}

**Resource-limit errors in the last ${lookback} min** (\`exceededCpu\` = error 1102): ${cpu_total}
${cpu_rows:+
| Worker | Status | Requests |
|---|---|---|
$cpu_rows}

Checked ${now}. Counts are sampled estimates from the GraphQL Analytics API.
EOF
)
echo "$report"
echo "alert: $alert"

if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  file="${RUNNER_TEMP:-/tmp}/cf-usage-report.md"
  printf '%s\n' "$report" > "$file"
  { echo "alert=$alert"; echo "pct=$pct"; echo "report=$file"; } >> "$GITHUB_OUTPUT"
fi
