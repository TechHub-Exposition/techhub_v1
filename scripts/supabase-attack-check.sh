#!/usr/bin/env bash
# Spikes in denied database requests and failed sign-ins on techhub-prod
# (docs/runbooks/alerts-and-keys.md §6).
#
# The publishable key is public, so an attacker skips the site and calls the Supabase API directly;
# those requests never touch our Worker. Supabase's API gateway logs every one of them (edge_logs),
# kept for 1 day on the Free plan, and the Management API can query them with a token that can
# read logs and nothing else. This counts, over the last LOOKBACK_MIN minutes:
#
#   denied       401/403 from the Data API, Storage and GraphQL: RLS or a grant said no, or the JWT
#                was missing/invalid. A probe for open tables looks like a burst of these.
#   auth_failed  4xx from Auth (/auth/v1): failed OAuth callbacks, bad or reused refresh tokens,
#                sign-in attempts against the disabled Email provider.
#   rate_limited 429 anywhere: Supabase's own rate limits kicked in.
#
# Healthy traffic has some of each (expired sessions refresh with a 401 first), so the thresholds
# are per window and meant to be tuned from the counts in the run summaries.
#
# Env:
#   SUPABASE_LOGS_TOKEN    Supabase access token: techhub-prod only, Logs Read only   (required)
#   SUPABASE_PROJECT_REF   techhub-prod's project ref                                  (required)
#   LOOKBACK_MIN           window in minutes                 (default 65: hourly schedule + slack)
#   DENIED_ALERT           alert when denied >= this         (default 300)
#   AUTH_FAILED_ALERT      alert when auth_failed >= this    (default 50)
#   RATE_LIMITED_ALERT     alert when rate_limited >= this   (default 100)
#
# Counts only: no IPs, paths with ids, or user ids leave Supabase. This runs in a public repo, so
# the step summary is public too.
#
# Prints a Markdown report. In GitHub Actions also writes `alert` (none, or a comma list of
# denied|auth_failed|rate_limited) and `summary` (one line) to $GITHUB_OUTPUT. Exits non-zero only
# when the check itself fails (bad token, API or query error), never because an alert fired.
set -euo pipefail

: "${SUPABASE_LOGS_TOKEN:?set SUPABASE_LOGS_TOKEN (techhub-prod, Logs: Read only)}"
: "${SUPABASE_PROJECT_REF:?set SUPABASE_PROJECT_REF}"
lookback=${LOOKBACK_MIN:-65}
denied_alert=${DENIED_ALERT:-300}
auth_alert=${AUTH_FAILED_ALERT:-50}
rl_alert=${RATE_LIMITED_ALERT:-100}
for v in "$lookback" "$denied_alert" "$auth_alert" "$rl_alert"; do
  case "$v" in ''|*[!0-9]*) echo "supabase-attack-check: thresholds must be whole numbers" >&2; exit 1 ;; esac
done
[[ "$SUPABASE_PROJECT_REF" =~ ^[a-z0-9]{20}$ ]] || { echo "supabase-attack-check: bad project ref" >&2; exit 1; }
(( lookback <= 1440 )) || { echo "supabase-attack-check: LOOKBACK_MIN max is 1440 (API limit)" >&2; exit 1; }

end=$(date -u +%Y-%m-%dT%H:%M:%SZ)
start=$(date -u -d "-${lookback} minutes" +%Y-%m-%dT%H:%M:%SZ)

# Supabase's logs SQL (ClickHouse dialect, one `logs` table, fields in the log_attributes map):
# supabase.com/docs/guides/observability/advanced-log-filtering
sql="select
  countIf(match(log_attributes['request.path'], '^/(rest|storage|graphql)/v1/')
          and toInt32OrZero(log_attributes['response.status_code']) in (401, 403)) as denied,
  countIf(match(log_attributes['request.path'], '^/auth/v1/')
          and toInt32OrZero(log_attributes['response.status_code']) between 400 and 499
          and toInt32OrZero(log_attributes['response.status_code']) != 429) as auth_failed,
  countIf(toInt32OrZero(log_attributes['response.status_code']) = 429) as rate_limited,
  count() as total
from logs
where source = 'edge_logs'"

api=${SUPABASE_API_URL:-https://api.supabase.com}   # override only to test against a stub
resp=$(curl -sS --fail-with-body --max-time 60 -G \
  "${api}/v1/projects/${SUPABASE_PROJECT_REF}/analytics/endpoints/logs" \
  -H "Authorization: Bearer $SUPABASE_LOGS_TOKEN" \
  --data-urlencode "sql=$sql" \
  --data-urlencode "iso_timestamp_start=$start" \
  --data-urlencode "iso_timestamp_end=$end") \
  || { echo "supabase-attack-check: request failed: ${resp:0:500}" >&2; exit 1; }

if [[ $(jq '.error // null | . != null and . != ""' <<<"$resp") == true ]]; then
  echo "supabase-attack-check: query error: $(jq -c .error <<<"$resp" | head -c 500)" >&2; exit 1
fi
row=$(jq -c '.result[0] // empty' <<<"$resp")
[[ -n "$row" ]] || { echo "supabase-attack-check: no result row: ${resp:0:500}" >&2; exit 1; }
# ClickHouse returns 64-bit counts as strings in JSON.
num() { jq -r --arg k "$1" '(.[$k] // "x") | tostring | if test("^[0-9]+$") then . else "x" end' <<<"$row"; }
denied=$(num denied); auth_failed=$(num auth_failed); rate_limited=$(num rate_limited); total=$(num total)
for v in "$denied" "$auth_failed" "$rate_limited" "$total"; do
  [[ "$v" != x ]] || { echo "supabase-attack-check: unexpected result shape: $row" >&2; exit 1; }
done

alerts=()
(( denied >= denied_alert )) && alerts+=(denied)
(( auth_failed >= auth_alert )) && alerts+=(auth_failed)
(( rate_limited >= rl_alert )) && alerts+=(rate_limited)
alert=$(IFS=,; echo "${alerts[*]:-none}")
summary="Last ${lookback} min: ${denied} denied DB/Storage requests (alert at ${denied_alert}), ${auth_failed} failed Auth requests (at ${auth_alert}), ${rate_limited} rate-limited (at ${rl_alert}), of ${total} API requests."

cat <<EOF
**Supabase API, ${start} to ${end}**

| Signal | Count | Alert at |
|---|---|---|
| Denied (401/403) on Data API, Storage, GraphQL | ${denied} | ${denied_alert} |
| Failed Auth requests (4xx, not 429) | ${auth_failed} | ${auth_alert} |
| Rate-limited (429) | ${rate_limited} | ${rl_alert} |
| All API requests | ${total} | |

alert: ${alert}
EOF

if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  { echo "alert=$alert"; echo "summary=$summary"; } >> "$GITHUB_OUTPUT"
fi
