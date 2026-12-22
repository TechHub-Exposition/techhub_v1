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
   - Variable `SUPABASE_URL`: the prod project URL (`https://<ref>.supabase.co`), used by
     `backup-storage.yml` to download from the public buckets. Not a secret. No secret key is
     needed: the object list comes from `SUPABASE_DB_URL`.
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

1. Create a new Supabase project in the same region. The steps below need an empty one: they don't
   merge a backup into a project that still has data.
2. Decrypt and unpack the newest backup: `age -d -i techhub-backup.key FILE | tar -xz`.
3. Check out the release that was live when the backup was taken (`git checkout vX.Y.Z`; `main` if it
   has no newer migrations), run `make install`, and apply its migrations with the new project's
   Session pooler URL:

   ```sh
   pnpm exec supabase db push --db-url "$NEW_PROJECT_DB_URL"
   ```

4. Load the data. This is the same script the drill runs. It refuses a database that already has
   users or events, and a failure rolls everything back:

   ```sh
   TARGET_DB_URL="$NEW_PROJECT_DB_URL" ./scripts/db-load-data.sh data.sql
   ```

   If that release predates `scripts/db-load-data.sh`, take the script from `main`.

   Don't load `schema.sql` instead of the migrations. `supabase db dump` leaves out what our
   migrations put in Supabase's own schemas: the `auth.users` triggers that create profiles, the
   storage policies, the cron jobs and the migration history. The load looks fine, then sign-up,
   uploads and emails fail and the next Release tries to run every migration again. `schema.sql` and
   `roles.sql` are there for reference and comparison.
5. Re-create what the dump does not hold: Auth providers (Google, LinkedIn) and redirect URLs,
   storage objects ("Covers and logos" below), Vault secrets (`alerts-and-keys.md`,
   `status-emails.md`), and project settings (see `docs/setup-accounts.md`).
6. The new project has new keys: update `NEXT_PUBLIC_SUPABASE_URL` and
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for prod and `SUPABASE_DB_URL` in the `production` and
   `backup` environments, then run Release with `patch`.
7. Record what happened and how long it took in the log below.

## Covers and logos (NFR-REL-3)

Weekly, Sundays `03:00 UTC` (`.github/workflows/backup-storage.yml`). `make backup-storage`
(`scripts/backup-storage.ts`) lists every object in `event-covers` and `page-logos` from
`storage.objects` over `SUPABASE_DB_URL`, downloads each from its public URL into
`<bucket>/<uid>/<uuid>.<ext>`, and writes `manifest.json` (bucket, key, bytes, content type). The
workflow tars and `age`-encrypts the directory and uploads `techhub-prod-storage-<UTC time>.tar.gz.age`,
kept **14 days** (two weekly copies). Until the `backup` environment has `SUPABASE_URL`, the run
skips with a warning instead of failing.

**Size.** On a private Free-plan repo, artifacts share 500 MB with the 35 nightly DB dumps. The run
fails before uploading if the archive is over `MAX_ARCHIVE_MB` (150) and writes the size to the job
summary every week. If it gets close, move covers to other storage before raising the limit (a
public repo doesn't count artifacts against the quota).

- **Manual run:** Actions > **Backup Storage** > **Run workflow**.
- **Decrypt and check:**
  ```sh
  mkdir -p storage-restore
  age -d -i techhub-backup.key techhub-prod-storage-....tar.gz.age | tar -xz -C storage-restore
  jq '.objectCount, .totalBytes' storage-restore/manifest.json
  ```
- **Restore** (lead, from a local checkout, with the TARGET project's URL and secret key from
  Infisical; never in CI or an agent session):
  ```sh
  SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SECRET_KEY=... make restore-storage DIR=storage-restore
  ```
  It uploads every manifest entry to the same bucket and key, so `events.cover_path` and
  `pages.logo_path` resolve again, and skips objects that already exist. Restored objects have no
  `owner`: public reads and admin deletes work, but the original uploader can't delete them through
  the app. Buckets and their policies come from the migrations, so restore the database first.
- **Drill:** against local Supabase (`make db-start`): take a backup with
  `SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres SUPABASE_URL=http://127.0.0.1:54321`,
  empty the buckets, restore with the local secret key, and compare object counts.

## Restore log

| Date | Backup | Who | Counts match | Time | Notes |
|---|---|---|---|---|---|
| 2026-12-22 | `techhub-prod-20261222T1422Z` | Shanuka | Partly: pages (13) and events (15, all approved) match the 2026-12-14 prod seed; users, profiles and audit log not compared with prod | 17 s | Drill into local Supabase, first run. Needed the `db-load-data.sh` fix (PR 226) |
