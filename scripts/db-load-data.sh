#!/usr/bin/env bash
# Load a backup's data.sql into a database that already has the repo's migrations and no users or
# events. Used by the restore drill (scripts/db-restore-test.sh) and by a real recovery
# (docs/runbooks/backup-restore.md), so the drill exercises the same load.
#
# Env: TARGET_DB_URL. Usage: scripts/db-load-data.sh DATA_SQL
#
# The dump has a COPY for every table, including a few that Supabase owns and `postgres` can read
# but not write (storage.buckets_vectors, storage.vector_indexes). Those are skipped when the backup
# holds no rows for them. If it does hold rows, this stops instead of dropping them silently.
set -euo pipefail

data=${1:?usage: db-load-data.sh DATA_SQL}
: "${TARGET_DB_URL:?TARGET_DB_URL is not set}"

sql() { psql "$TARGET_DB_URL" -X -v ON_ERROR_STOP=1 -At -F ' ' "$@"; }

if [ "$(sql -c "select to_regclass('public.events') is not null")" != t ]; then
  echo "db-load-data: the target has no public.events. Apply the migrations first." >&2; exit 1
fi
if [ "$(sql -c 'select exists (select from auth.users) or exists (select from public.events)')" != f ]; then
  echo "db-load-data: the target already has users or events, and loading would erase them. Refusing." >&2
  exit 1
fi

# "schema"."table" <row count>, one line per COPY block.
counts=$(awk '
  copying && $0 == "\\." { print table, rows; copying = 0; next }
  copying { rows++; next }
  /^COPY / { table = $2; rows = 0; copying = 1 }' "$data")
test -n "$counts" || { echo "db-load-data: $data has no COPY statements." >&2; exit 1; }

load=() skip=()
while read -r table rows access; do
  if [ "$access" = ok ]; then
    load+=("$table")
  elif [ "$rows" = 0 ] && [[ "$table" != '"public".'* && "$table" != '"private".'* ]]; then
    echo "Skipping $table: $access on the target, no rows in the backup"
    skip+=("$table")
  else
    echo "db-load-data: $table is $access on the target, and the backup has $rows row(s) for it." >&2
    exit 1
  fi
done < <(sql -v counts="$counts" <<'SQL'
select split_part(line, ' ', 1), split_part(line, ' ', 2),
  case when to_regclass(split_part(line, ' ', 1)) is null then 'missing'
       when has_table_privilege(to_regclass(split_part(line, ' ', 1)), 'INSERT')
        and has_table_privilege(to_regclass(split_part(line, ' ', 1)), 'TRUNCATE') then 'ok'
       else 'read-only' end
from regexp_split_to_table(:'counts', E'\n') as line;
SQL
)
test "${#load[@]}" -gt 0 || { echo "db-load-data: could not check the target's tables." >&2; exit 1; }

# Migrations insert lookup rows (event types, cities, ...). Empty every table that gets loaded, so
# the COPYs don't collide with them. Everything runs in one transaction: a failure changes nothing.
umask 077
filtered=$(mktemp)
trap 'rm -f "$filtered"' EXIT
tables=$(IFS=,; echo "${load[*]}")
awk -v skip="${skip[*]-}" '
  BEGIN { n = split(skip, names, " "); for (i = 1; i <= n; i++) skipped[names[i]] = 1 }
  !copying && /^COPY / { copying = 1; drop = ($2 in skipped) }
  !drop { print }
  copying && $0 == "\\." { copying = 0; drop = 0 }' "$data" > "$filtered"
psql "$TARGET_DB_URL" -X --single-transaction -v ON_ERROR_STOP=1 -q -o /dev/null \
  -c 'set session_replication_role = replica' \
  -c "truncate $tables cascade" \
  -f "$filtered"
