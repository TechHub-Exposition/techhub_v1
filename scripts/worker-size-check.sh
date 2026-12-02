#!/usr/bin/env bash
# Workers Free caps a Worker at 3 MiB gzipped. Fail early (at 2.75 MiB) so we notice growth
# before a deploy is rejected. Run after `make build-worker`.
set -euo pipefail
limit_kib=${WORKER_GZIP_LIMIT_KIB:-2816}
out=$(pnpm exec wrangler deploy --dry-run --env="" --outdir .wrangler/dry-run 2>&1)
line=$(grep -o 'Total Upload: .*' <<<"$out" || true)
if [[ -z "$line" ]]; then echo "$out" >&2; echo "worker-size: could not read upload size" >&2; exit 1; fi
gzip_kib=$(sed -E 's/.*gzip: ([0-9.]+) KiB.*/\1/' <<<"$line")
echo "worker-size: $line (limit ${limit_kib} KiB gzip)"
awk -v s="$gzip_kib" -v l="$limit_kib" 'BEGIN { exit !(s <= l) }' || {
  echo "worker-size: over budget. Workers Free allows 3 MiB gzipped." >&2; exit 1; }
