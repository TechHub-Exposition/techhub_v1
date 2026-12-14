#!/usr/bin/env bash
# Dump the PRODUCTION database (roles, schema, data), check it, and encrypt it with age.
# Used by .github/workflows/backup.yml (nightly) and release.yml (right before prod migrations).
# Read-only: `supabase db dump` runs pg_dump, which never writes to the database.
#
# Env: SUPABASE_DB_URL (prod Session pooler), BACKUP_AGE_RECIPIENT (age1... public key).
# Usage: scripts/db-backup.sh NAME_PREFIX OUT_DIR
# Writes OUT_DIR/<NAME_PREFIX>-<UTC time>.tar.gz.age and prints `name=<that name>` to $GITHUB_OUTPUT
# when set. The plaintext dump is removed on exit, also on failure.
set -euo pipefail

prefix=${1:?usage: db-backup.sh NAME_PREFIX OUT_DIR}
out=${2:?usage: db-backup.sh NAME_PREFIX OUT_DIR}
: "${SUPABASE_DB_URL:?SUPABASE_DB_URL is not set}"
: "${BACKUP_AGE_RECIPIENT:?BACKUP_AGE_RECIPIENT is not set}"
case "$BACKUP_AGE_RECIPIENT" in
  age1*) ;;
  *) echo "db-backup: BACKUP_AGE_RECIPIENT must be an age public key (age1...)." >&2; exit 1 ;;
esac

umask 077
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT

pnpm exec supabase db dump --db-url "$SUPABASE_DB_URL" --role-only -f "$dir/roles.sql"
pnpm exec supabase db dump --db-url "$SUPABASE_DB_URL" -f "$dir/schema.sql"
pnpm exec supabase db dump --db-url "$SUPABASE_DB_URL" --data-only --use-copy -f "$dir/data.sql"

# Sanity checks. pg_dump writes a COPY block for every table, empty ones included, so a table that
# is in the schema but has no COPY means the data dump is incomplete.
tail -n 5 "$dir/data.sql" | grep -q '^RESET ALL;' \
  || { echo "db-backup: data.sql does not end with RESET ALL; the data dump looks truncated." >&2; exit 1; }
if grep -qE '^CREATE TABLE( IF NOT EXISTS)? "public"\."events" ' "$dir/schema.sql"; then
  grep -qE '^COPY "public"\."events" ' "$dir/data.sql" \
    || { echo "db-backup: schema.sql has public.events but data.sql has no COPY for it." >&2; exit 1; }
else
  # Before the first release has migrated prod there is no app schema, but Auth and Storage data
  # still exist, so back up what there is.
  echo "::warning::Prod has no public.events table yet (no release has migrated it). Backing up what exists."
fi
ls -l "$dir"

name="$prefix-$(date -u +%Y%m%dT%H%MZ)"
mkdir -p "$out"
tar -C "$dir" -czf - roles.sql schema.sql data.sql | age -r "$BACKUP_AGE_RECIPIENT" -o "$out/$name.tar.gz.age"
ls -l "$out/$name.tar.gz.age"
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then echo "name=$name" >> "$GITHUB_OUTPUT"; fi
