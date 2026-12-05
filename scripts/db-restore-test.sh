#!/usr/bin/env bash
# NFR-REL-2 restore drill: load an encrypted backup from .github/workflows/backup.yml into the
# LOCAL Supabase database (Docker), never a hosted project, so prod personal data doesn't land in
# the shared dev project. Usage: make db-restore-test FILE=techhub-prod-....tar.gz.age AGE_IDENTITY=key.txt
#
# Schema comes from the repo's migrations (`supabase db reset --no-seed`), data from the backup's
# data.sql. That is the same path as a real recovery onto a new project whose migrations are
# current (docs/runbooks/backup-restore.md). Needs: age, psql, a running `make db-start`.
set -euo pipefail

file=${1:?usage: db-restore-test.sh FILE AGE_IDENTITY}
identity=${2:?usage: db-restore-test.sh FILE AGE_IDENTITY}
db_url=${LOCAL_DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}

case "$db_url" in
  *@127.0.0.1:*|*@localhost:*) ;;
  *) echo "db-restore-test: LOCAL_DB_URL must point at the local database. Refusing." >&2; exit 1 ;;
esac
for bin in age psql; do
  command -v "$bin" >/dev/null || { echo "db-restore-test: $bin is not installed." >&2; exit 1; }
done

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
chmod 700 "$work"
start=$(date +%s)

echo "Decrypting $file"
age -d -i "$identity" "$file" | tar -xz -C "$work"
test -s "$work/data.sql" || { echo "db-restore-test: data.sql is missing or empty." >&2; exit 1; }

echo "Resetting the local database to the repo's migrations (no seed)"
pnpm exec supabase db reset --no-seed

# Migrations insert lookup rows (event types, cities, ...). Empty every table the dump has data for,
# so the COPYs don't collide with them.
tables=$(grep -oE '^COPY [^ (]+' "$work/data.sql" | cut -d' ' -f2 | sort -u | paste -sd, -)
test -n "$tables" || { echo "db-restore-test: data.sql has no COPY statements." >&2; exit 1; }

echo "Loading data"
psql "$db_url" --single-transaction -v ON_ERROR_STOP=1 -q \
  -c 'set session_replication_role = replica' \
  -c "truncate $tables cascade" \
  -f "$work/data.sql"

elapsed=$(( $(date +%s) - start ))
echo
echo "Row counts after restore:"
psql "$db_url" -At -F ' ' -c "
  select 'auth.users', count(*) from auth.users
  union all select 'public.profiles', count(*) from public.profiles
  union all select 'public.pages', count(*) from public.pages
  union all select 'public.events', count(*) from public.events
  union all select 'public.events approved', count(*) from public.events where status = 'approved'
  union all select 'public.audit_log', count(*) from public.audit_log"
echo
echo "Restore finished in ${elapsed}s. Record the date, backup name, counts and time in"
echo "docs/runbooks/backup-restore.md (Restore log). Run 'make db-reset' afterwards to drop the prod data."
