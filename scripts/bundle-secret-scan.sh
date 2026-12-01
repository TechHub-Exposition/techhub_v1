#!/usr/bin/env bash
# SEC-5: fail if anything that looks like a Supabase secret/service-role key reaches files served
# to browsers. Run after `next build` (scans .next/static) and/or the OpenNext build
# (scans .open-next/assets).
set -euo pipefail

dirs=()
[[ -d .next/static ]] && dirs+=(.next/static)
[[ -d .open-next/assets ]] && dirs+=(.open-next/assets)
if [[ ${#dirs[@]} -eq 0 ]]; then
  echo "bundle-scan: no build output found; run 'make build' first." >&2
  exit 1
fi

# service_role in clear text, new-style secret keys (supabase-js itself contains the bare
# "sb_secret_" prefix, so require a key body), and the base64 of "service_role" as it
# appears inside a legacy JWT payload at each of the three base64 alignments.
patterns='service_role|sb_secret_[A-Za-z0-9_-]{16,}|c2VydmljZV9yb2xl|NlcnZpY2Vfcm9sZ|zZXJ2aWNlX3JvbG'

# Also look for the literal values of any secret env vars present in this environment.
for var in SUPABASE_SERVICE_ROLE_KEY SUPABASE_SECRET_KEY; do
  val="${!var:-}"
  if [[ -n "$val" ]]; then patterns+="|$(printf '%s' "$val" | sed 's/[][\.*^$/|()+?{}]/\\&/g')"; fi
done

if grep -rIlE "$patterns" "${dirs[@]}"; then
  echo "bundle-scan: possible server secret in client assets (files above). Failing (SEC-5)." >&2
  exit 1
fi
echo "bundle-scan: clean (${dirs[*]})"
