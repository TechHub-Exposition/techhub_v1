#!/usr/bin/env bash
# Push an ops alert to the lead's phone through ntfy (docs/runbooks/alerts-and-keys.md).
# No-op when ALERT_NTFY_URL is unset, so forks, previews and an unconfigured repo stay quiet.
# Never fails the calling job: an alert that can't be sent must not hide the real failure.
#
# Env:  ALERT_NTFY_URL  https://ntfy.sh/<secret topic>  (GitHub repository secret)
# Usage: scripts/ntfy-alert.sh TITLE MESSAGE [PRIORITY 1-5, default 4] [CLICK_URL]
#
# Alerts say what broke and link the run. Never put names, emails or other personal data in them:
# anyone who learns the topic name can read it.
set -uo pipefail

title=${1:?usage: ntfy-alert.sh TITLE MESSAGE [PRIORITY] [CLICK_URL]}
message=${2:?usage: ntfy-alert.sh TITLE MESSAGE [PRIORITY] [CLICK_URL]}
priority=${3:-4}
click=${4:-}

if [[ -z "${ALERT_NTFY_URL:-}" ]]; then
  echo "ntfy-alert: ALERT_NTFY_URL not set; not sending."
  exit 0
fi
case "$ALERT_NTFY_URL" in
  https://*) ;;
  *) echo "::warning::ALERT_NTFY_URL must be an https URL; not sending."; exit 0 ;;
esac

args=(-sS --max-time 15 --retry 2 -o /dev/null -w '%{http_code}'
      -H "Title: $title" -H "Priority: $priority" -H "Tags: rotating_light")
[[ -n "$click" ]] && args+=(-H "Click: $click")
code=$(curl "${args[@]}" --data-binary "$message" "$ALERT_NTFY_URL") || code=000
if [[ "$code" != 2* ]]; then
  echo "::warning::ntfy-alert: sending failed (HTTP $code)."
else
  echo "ntfy-alert: sent."
fi
exit 0
