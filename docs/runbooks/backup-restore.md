# Backup and restore (NFR-REL-1..4)

| | |
|---|---|
| What | Production database: roles, schema and data (`supabase db dump`, three files) |
| When | Daily, 02:00 Asia/Colombo (`.github/workflows/backup.yml`), plus manual runs from the Actions tab |
| Where | GitHub Actions artifact `techhub-prod-<UTC time>`, kept 35 days |
| Encryption | `age`, to the public key in the `backup` environment. The private key is never in GitHub |
| RPO | 24 hours (NFR-REL-4) |
| RTO | Best effort, within one working day (NFR-REL-4) |
| Not included | Storage objects (covers, logos). See "Covers" below |

Artifacts instead of R2: R2 needs a payment card on the Cloudflare account, which
`docs/decisions/0002-kv-incremental-cache.md` rules out. The SRS (NFR-REL-1) still says R2 and
needs the same update as the cache change.

## One-time setup (lead)

1. **Key pair.** On a trusted machine: `age-keygen -o techhub-backup.key`. It prints the public key
   (`age1...`). Store the whole key file in Infisical `prod` (lead and Oshan only) and one offline
   copy. Without it no backup can be restored, so losing it is the same as having no backups.
2. **GitHub environment `backup`** (Settings > Environments > New environment):
   - Secret `SUPABASE_DB_URL`: the prod **Session pooler** connection string (Supabase > Connect).
     Not the direct `db.<ref>.supabase.co` host: it is IPv6-only and GitHub runners have no IPv6.
   - Secret `SUPABASE_URL`: the prod Supabase project URL (`https://<ref>.supabase.co`), used by `backup-storage.yml`.
   - Secret `SUPABASE_SECRET_KEY`: the prod Supabase secret / `service_role` key, used by `backup-storage.yml` to list and download `event-covers`.
   - Variable `BACKUP_AGE_RECIPIENT`: the `age1...` public key.
   - Deployment branches: `main` only. No required reviewer, or the nightly run waits for an
     approval that nobody gives.
3. Run both `Backup` and `Backup Storage` once from the Actions tab (`workflow_dispatch`) and check the artifacts appear.

## Watching it

- A failed scheduled run emails the person who last changed the `cron` line in `backup.yml`. Make
  sure that is someone who reads it, or have someone watch the workflow.
- Acceptance (NFR-REL-1): green for 3 consecutive days before launch.
- Size: Actions artifacts share the organisation's **500 MB** free storage with Packages. 35 daily
  dumps must fit with room to spare. Check an artifact's size now and then; if 35 × size gets near
  the limit, shorten `retention-days` (minimum that still meets NFR-REL-1 is 30) or move storage.
- Project pausing: the SRS expects the daily dump to keep the Free project from pausing. Supabase
  documents pausing as based on "database activity" but doesn't say whether a `pg_dump` counts.
  Watch for the pause warning email in the first weeks.

## Restore drill (NFR-REL-2)

Restores into the **local** Supabase in Docker, not the shared dev project, so prod personal data
never lands where every developer can read it. Needs `age`, `psql` and Docker.

1. Actions > Backup > a green run > download the artifact, and unzip it to get
   `techhub-prod-....tar.gz.age`.
2. `make db-start`
3. `make db-restore-test FILE=techhub-prod-....tar.gz.age AGE_IDENTITY=path/to/techhub-backup.key`
   (resets the local DB to the repo's migrations, then loads the backup's data).
4. Check the printed counts against prod (Supabase dashboard > Table editor), open the app against
   the local stack if needed, and add a row to the log below.
5. `make db-reset` to drop the prod data, and delete the downloaded files.

The drill restores data onto the repo's current migrations. If prod is behind or ahead of `main`,
the load fails on a column mismatch: restore a backup taken after the last migration was applied.

## Real recovery

1. Create a new Supabase project (or restore into the existing one if it still exists), in the same
   region.
2. Decrypt and unpack the newest backup: `age -d -i techhub-backup.key FILE | tar -xz`.
3. Load it as Supabase documents for CLI backups, with the new project's Session pooler URL:

   ```sh
   psql --single-transaction --variable ON_ERROR_STOP=1 \
     --file roles.sql --file schema.sql \
     --command 'SET session_replication_role = replica' \
     --file data.sql --dbname "$NEW_PROJECT_DB_URL"
   ```

4. Re-create what the dump does not hold: Auth providers (Google, LinkedIn) and redirect URLs,
   storage buckets and their objects, and project settings (see `docs/setup-accounts.md`).
5. The new project has new keys: update `NEXT_PUBLIC_SUPABASE_URL` and
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for prod and `SUPABASE_DB_URL` in the `production` and
   `backup` environments, then deploy with a new `v*` tag.
6. Record what happened and how long it took in the log below.

## Covers (NFR-REL-3)

Weekly on Sunday at `03:00 UTC` (`.github/workflows/backup-storage.yml`), `scripts/backup-storage.ts`
recursively lists and downloads all objects from the production `event-covers` bucket into a
temporary directory preserving `<uid>/<uuid>.webp` paths, writes `manifest.json` with the object
count and byte totals, archives the directory with `tar`, encrypts it with `age` to
`BACKUP_AGE_RECIPIENT`, and uploads `techhub-prod-covers-<UTC time>.tar.gz.age` as a GitHub Actions
artifact kept for 35 days (R2 is skipped to avoid adding a payment card).

- **Manual trigger:** Actions > **Backup Storage** > **Run workflow** (`workflow_dispatch`).
- **Decrypt and inspect:**
  ```sh
  mkdir -p covers-restore
  age -d -i techhub-backup.key techhub-prod-covers-....tar.gz.age | tar -xz -C covers-restore
  cat covers-restore/manifest.json
  ```
- **Restore:** Re-upload the `<uid>/<uuid>.webp` files from `covers-restore/` into the target
  project's `event-covers` bucket using the Supabase Storage API or dashboard, preserving the
  `<uid>/<uuid>.webp` object keys referenced by `public.events.cover_path`.

## Restore log

| Date | Backup | Who | Counts match | Time | Notes |
|---|---|---|---|---|---|
| | | | | | |
