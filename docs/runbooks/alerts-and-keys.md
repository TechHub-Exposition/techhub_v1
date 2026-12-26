# Phone alerts, job heartbeats, database checks and key audit

Adds to `docs/runbooks/monitoring.md` (quota and CPU alerts, uptime). Everything here is free and
prod-only: dev, previews and forks never send an alert.

```mermaid
flowchart LR
  subgraph GitHub Actions
    UA[Usage alert, every 3 h]
    BK[Nightly DB backup]
    BS[Weekly storage backup]
    RL[Release]
  end
  subgraph Prod Worker techhub
    W[onRequestError]
  end
  subgraph techhub-prod Postgres
    EM[send-status-emails, every minute]
    CC[cover cleanup, weekly]
    UR[user_roles change trigger]
  end
  SA[Security alert workflow, hourly]
  SL[Supabase API logs]
  HC[healthchecks.io]
  N[ntfy app on the lead's phone]
  E[Email]
  UA -- quota / CPU / check broke --> N
  BK -- failure --> N
  BS -- failure --> N
  RL -- failure, security check --> N
  W -- server error, max 1 per 15 min per isolate --> N
  BK -- ping, or /fail --> HC
  EM -- ping every 5 min --> HC
  CC -- weekly ping, or /fail --> HC
  HC -- missed or failed ping --> N
  HC --> E
  UR -- admin / organizer granted or removed, max 10/h --> N
  SL -- denied, failed sign-in, 429 counts --> SA
  SA -- over threshold --> N
```

| What goes wrong | Who notices | You get |
|---|---|---|
| A page, route handler or Server Action throws on prod | The Worker (`src/instrumentation.ts`) | ntfy push, at most one per 15 minutes per isolate |
| Workers quota at 70%, CPU-limit errors, or the check itself broke | Usage alert workflow | ntfy push + `ops-alert` issue (as before) |
| Nightly DB backup fails | Backup workflow | ntfy push, healthchecks.io `/fail` |
| Nightly DB backup doesn't run at all | healthchecks.io | ntfy push + email |
| Weekly storage backup fails | Backup Storage workflow | ntfy push |
| A release step fails, or prod fails the database security check | Release workflow | ntfy push |
| Status emails stop being sent (pg_cron stopped, job erroring) | healthchecks.io | ntfy push + email |
| Weekly cover cleanup refuses, fails a delete, or doesn't run | healthchecks.io | ntfy push + email |
| Someone gains or loses admin, organizer or author | Trigger on `public.user_roles` (§5) | ntfy push within a minute, max priority for admin |
| Burst of denied Data API / Storage requests, failed sign-ins, or rate limiting | Security alert workflow, hourly (§6) | ntfy push |
| Site down | Better Stack (status page techhub-exposition.betteruptime.com) | Email / push per its settings |

Alerts never carry names, emails, real URLs or error messages: only what broke, the route pattern
(`/events/[slug]`), Next's error digest and a link to the run. Details are in Cloudflare >
Workers & Pages > `techhub` > Logs (search the digest) or in the Actions run.

## One-time setup (lead)

### 1. ntfy: the phone app

1. Install **ntfy** from the Play Store or App Store.
2. Make a secret topic name on your computer:
   `node -e "console.log('techhub-' + require('crypto').randomBytes(16).toString('hex'))"`.
   Anyone who knows it can read and send to it, so treat it like a password (Infisical `prod`).
3. In the app: **+** > topic = that name > server `ntfy.sh` > Subscribe. Allow notifications.
4. Test: `curl -d "Hello from Techhub" https://ntfy.sh/<topic>`. The phone should buzz.
5. Save `https://ntfy.sh/<topic>` as `ALERT_NTFY_URL` in two places:
   - GitHub > Settings > Secrets and variables > Actions > **Repository secret** `ALERT_NTFY_URL`.
     Repository level so the `monitoring`, `backup` and `production` jobs all see it. The worst
     anyone with Write access could do with it is send you fake alerts.
   - Cloudflare (Sasi's account) > Workers & Pages > `techhub` > Settings > Variables and Secrets >
     Add > type **Secret**, name `ALERT_NTFY_URL`. Not on `techhub-dev`. Takes effect at once, no
     release needed (the release that ships `src/instrumentation.ts` must be out first).
6. Test the GitHub side: Actions > Usage alert > Run workflow with `alert_pct` = `0`. Expect a
   `TEST:` push, plus the issue as before. Close the issue.

### 2. healthchecks.io: notices when jobs stop

1. Sign up at healthchecks.io (free Hobbyist plan: 20 checks).
2. Integrations > add **ntfy** (server `https://ntfy.sh`, your topic) and **Email**. Press Test on
   each.
3. Create three checks (Period / Grace) and copy each one's ping URL (`https://hc-ping.com/<uuid>`):

   | Check | Period | Grace | Its ping URL goes in |
   |---|---|---|---|
   | Techhub nightly backup | 1 day | 3 hours | GitHub `backup` environment secret `BACKUP_HEALTHCHECK_URL` |
   | Techhub status emails | 5 minutes | 15 minutes | prod Vault secret `healthcheck_email_cron_url` |
   | Techhub cover cleanup | 7 days | 1 day | prod Vault secret `healthcheck_cover_cleanup_url` |

   Grace for the backup is 3 hours because GitHub can start scheduled runs late.
4. Vault secrets: Supabase > `techhub-prod` > SQL Editor (needs the release with migration
   `20261221000000_ops_heartbeats_and_cover_cleanup` to be out):

   ```sql
   select vault.create_secret('https://hc-ping.com/<status-emails-uuid>', 'healthcheck_email_cron_url');
   select vault.create_secret('https://hc-ping.com/<cover-cleanup-uuid>', 'healthcheck_cover_cleanup_url');
   ```

   Never on `techhub-dev`, or dev pings would hide a stopped prod job.
5. Check: within 10 minutes "Techhub status emails" turns green. Actions > Backup > Run workflow
   turns "Techhub nightly backup" green. "Techhub cover cleanup" turns green after the first
   Sunday run once step 3 below is done.

### 3. Cover cleanup without a secret key in GitHub

The weekly orphaned-cover cleanup (NFR-COST-3) used to be a GitHub workflow that needed the prod
`SUPABASE_SERVICE_ROLE_KEY` in a `storage-cleanup` environment. It now runs inside Postgres
(pg_cron + pg_net), and the key lives in Supabase Vault, which only database owners can read. The
`storage-cleanup` environment and the `storage_cleanup` role are no longer needed: don't create
them.

1. Supabase > `techhub-prod` > Project Settings > API Keys > Secret keys > **Add new secret key**,
   name `cover-cleanup`. A key of its own can be revoked without touching anything else.
2. SQL Editor:

   ```sql
   select vault.create_secret('https://<prod-ref>.supabase.co', 'project_url');
   select vault.create_secret('<the sb_secret_... key>', 'storage_cleanup_key');
   ```

3. Optional dry check, read-only: `select * from private.list_orphaned_covers();` lists what the
   next Sunday run (03:17 UTC) would delete. It refuses and pings `/fail` if a bucket looks more
   than 20% orphaned (or over 200 objects), which means a path-matching bug, not real orphans.
4. After the first run: `select action, target_id, created_at from public.audit_log where action =
   'storage.orphaned_cover_deleted' order by created_at desc limit 20;`

### 4. Database security checks after each release

- **Automatic.** CI runs `make db-security-check` on every PR, and Release runs it on
  `techhub-prod` right after deploying. It fails on a public table without RLS, a view API roles
  can read that isn't `security_invoker`, a `SECURITY DEFINER` function without a pinned
  `search_path`, or an API role that can write `public.user_roles`. A failure on prod means
  something was made by hand in the dashboard: fix it with a migration, never in the dashboard.
- **Manual, after each release (2 minutes).** Supabase > `techhub-prod` > Advisors > **Security
  Advisor** > Refresh. Fix anything marked Error with a migration. Read the Warnings too; some
  don't apply here (for example leaked password protection: the Email provider is off).
- Locally against prod (read-only): `SUPABASE_DB_URL=<prod session pooler URL> make db-security-check`.

### 5. Role-change alerts (admin, organizer, author)

Any insert, update, delete or truncate on `public.user_roles` sends one push per statement:
which role, how many, the new totals, and whether a signed-in admin did it in the app or someone
ran SQL. No ids, names or emails. At most 10 per rolling hour (the 10th says so),
counted separately for changes to admins and for other roles; account
deletions also show up, as removals. Needs the release with migration
`20261221010000_role_change_alerts`.

1. Supabase > `techhub-prod` > SQL Editor, with the same `https://ntfy.sh/<topic>` as
   `ALERT_NTFY_URL`:

   ```sql
   select vault.create_secret('https://ntfy.sh/<topic>', 'alert_ntfy_url');
   ```

   Never on `techhub-dev`. If you change the topic later:
   `select vault.update_secret((select id from vault.secrets where name = 'alert_ntfy_url'), 'https://ntfy.sh/<new>');`
2. Test without changing anyone's rights (sends a push, changes nothing):

   ```sql
   select private.send_ops_alert('test', 'TEST: Techhub role alert', 'Vault secret works.');
   ```

### 6. Hourly check for denied requests and failed sign-ins

The publishable key is public, so a probe skips the site and calls the Supabase API directly. The
`Security alert` workflow (`.github/workflows/security-alert.yml`, `scripts/supabase-attack-check.sh`)
reads Supabase's API logs (kept 1 day on Free) every hour and pushes when, over the last 65 minutes:

| Count | Default alert at | Variable to change it (`monitoring` env) |
|---|---|---|
| 401/403 from the Data API, Storage, GraphQL (RLS or grants said no, bad JWT) | 300 | `SECURITY_DENIED_ALERT` |
| 4xx from Auth (failed callbacks, bad refresh tokens, disabled providers) | 50 | `SECURITY_AUTH_FAILED_ALERT` |
| 429 anywhere (Supabase's own rate limits) | 100 | `SECURITY_RATE_LIMITED_ALERT` |

Healthy traffic produces some of each (an expired session gets a 401 before it refreshes). The
defaults are guesses: after a week, read the counts in a few run summaries (Actions > Security
alert) and set each threshold to about 3x the busiest normal hour.

1. Supabase > Account (avatar) > **Access Tokens** > Generate new token. Pick the fine-grained /
   scoped option: organization and project **`techhub-prod` only**, permission **Logs: Read only**
   (`analytics_logs_read`), nothing else. Set an expiry if offered and note the date in Infisical.
   Never use a full-access personal token here: it can change every project you own.
2. GitHub > Settings > Environments > `monitoring`: secret `SUPABASE_LOGS_TOKEN` = the token,
   variable `SUPABASE_PROD_REF` = the prod project ref.
3. Actions > Security alert > Run workflow with **test** ticked. Expect a `TEST:` push with the
   current counts. A red run with "query error" means Supabase changed its logs SQL; the run log
   has the message (this was written against their ClickHouse-dialect docs and could not be tried
   against a real project from the build machine).

Until step 2 is done the workflow skips. A broken check (expired token) pushes at most every
6 hours.

## Key audit (D1)

Each key does one job. Production keys stay with the lead (Oshan as backup, Infisical `prod`).

| Key | Where it lives | Can do | Who knows it |
|---|---|---|---|
| `techhub-prod` DB password (`SUPABASE_DB_URL`) | GitHub `production` and `backup` environments, Infisical `prod` | Everything in the prod database, including reading Vault | Lead, Oshan |
| `techhub-dev` DB password | GitHub `dev` environment, developers' `.env.local` | Everything in dev | Lead, developers |
| Cloudflare deploy token (`CLOUDFLARE_API_TOKEN`, Sasi's account) | GitHub `production` | Deploy Workers, KV, D1 in Sasi's account | Lead |
| Cloudflare preview token (our account) | GitHub `preview` | Deploy preview Workers | Lead |
| `CF_ANALYTICS_TOKEN` | GitHub `monitoring` | Read account analytics | Lead |
| `CF_ANALYTICS_API_TOKEN` | Worker secret on `techhub` | Read account analytics (Admin > Analytics) | Lead |
| `TURNSTILE_SECRET`, `REVALIDATE_SECRET`, `COMING_SOON_KEY` | Worker secrets on `techhub` (`REVALIDATE_SECRET` also GitHub `production`) | Verify captchas, purge caches, unlock the gate | Lead |
| `ALERT_NTFY_URL` | GitHub repository secret, Worker secret on `techhub` | Read and send alerts on the topic | Lead |
| `BACKUP_HEALTHCHECK_URL` | GitHub `backup` | Mark the backup check up or down | Lead |
| Backup `age` private key | Infisical `prod` + one offline copy. Never GitHub | Open backups | Lead, Oshan |
| `resend_api_key` | prod Vault | Send email as techhub.exposition.lk | Lead |
| `storage_cleanup_key` (`cover-cleanup` secret key) | prod Vault | Bypasses RLS on the whole project; used only for Storage deletes | Lead |
| healthchecks ping URLs | prod Vault | Mark a check up or down | Lead |
| `alert_ntfy_url` | prod Vault (same topic as `ALERT_NTFY_URL`) | Read and send alerts on the topic | Lead |
| `SUPABASE_LOGS_TOKEN` | GitHub `monitoring` | Read `techhub-prod` logs only | Lead |

**The service_role / secret keys** bypass all database security. After this change no GitHub
secret holds one. The only one in use is `cover-cleanup`, in Vault. Vault is readable only by
database owners, who can already do everything, so it reaches no one new. `make restore-storage`
needs a secret key on the lead's machine during a restore only; create a temporary one and delete
it afterwards. If a legacy `service_role` JWT was ever pasted anywhere, rotate the JWT secret.

**Read-only backup login: tried, not possible with `supabase db dump`.** A `techhub_backup` role
with `BYPASSRLS` and `pg_read_all_data` was tested on a local Supabase stack. `supabase db dump`
always runs `SET ROLE postgres`, which that role can't do, so all three dumps fail. Making it a
member of `postgres` would give it full rights back. So the `backup` environment keeps the full prod
URL. What limits it: the environment only runs on `main`, and `scripts/db-backup.sh` only calls
`pg_dump`. Revisit if the backup moves to plain `pg_dump` with the Supabase exclusions.

**Access hygiene.** GitHub: only the lead is Admin; anyone with Write can merge to `main`, which
runs the backup with the prod URL, so give Write only to people trusted with prod data. Cloudflare
(Sasi's account): members are Sasi and the lead. Supabase `techhub-prod`: lead and Oshan only.
Remove people on their last day.

## When an alert fires

- **Server error.** Workers Logs, search the digest. One alert per 15 minutes per isolate, so
  "N more errors" in the push means it's ongoing.
- **Backup failed / missed.** Open the run, fix, Actions > Backup > Run workflow. A missed run
  with a green workflow history means the schedule was disabled (GitHub disables schedules after 60
  days without commits on a public repo).
- **Status emails check down.** SQL Editor:
  `select status, return_message, start_time from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'send-status-emails') order by start_time desc limit 5;`
- **Cover cleanup `/fail`.** `select * from cron.job_run_details where command like '%orphaned_cover%' order by start_time desc limit 4;`
  and the warnings in Supabase > Logs > Postgres. A refusal deletes nothing.
- **Role change you didn't make.** SQL Editor:
  `select at, actor_id, db_user, action, before, after from public.audit_log where target_table = 'user_roles' order by at desc limit 10;`
  If it says "By: SQL" and nobody on the team ran SQL, assume the prod DB password leaked: delete
  the role row, reset the database password (Project Settings > Database), update
  `SUPABASE_DB_URL` in GitHub `production` and `backup`, and check `public.audit_log` for what
  else that session did. If it came "from the app", find which admin `actor_id` is and ask them.
- **Unusual API traffic.** Supabase > `techhub-prod` > Logs > API Gateway (edge logs), filter the
  last hour by status 401/403 or path `/auth/v1`. A single IP hitting many `/rest/v1/<table>`
  paths is a probe: RLS is doing its job, so check `make db-security-check` and the Security
  Advisor are clean, and nothing else is needed. A flood on `/auth/v1` from one IP: Supabase's
  Auth rate limits (Authentication > Rate Limits) can be lowered. Our Cloudflare rule
  (`cloudflare-waf.md`) does not cover `supabase.co`.
- **Release failed.** Open the run. If it failed after "Apply migrations", the schema is already
  live: fix forward with a new release.
