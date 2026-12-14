# Production launch: techhub.exposition.lk

The one ordered guide for taking Techhub from "dev only" to production at
`https://techhub.exposition.lk`, through the `v0.1.0` bring-up and the `v1.0.0` T1 launch. Later
releases follow `docs/runbooks/release.md`. Background on the accounts and why prod sits in Sasi's
Cloudflare account: `docs/setup-accounts.md`.

Do the steps in order. Each one names who does it:

- **[Lead]**: only the lead can do it (accounts, DNS, dashboards, secrets). Values go straight into
  a dashboard or GitHub settings, **never** into chat, a PR or a coding agent.
- **[PR]**: a normal pull request to `main`. Anyone can open it; the lead reviews it.
- **[CI]**: GitHub Actions does it; you approve or watch.

Nothing here needs a payment card. Prod runs on Workers Free and Supabase Free.

## The flow

```mermaid
flowchart TD
  subgraph A["A. Before the first release"]
    A0[A0 Ask Sasi: other Workers, MX, no techhub record] --> A1[A1 2FA]
    A1 --> A2[A2 Check techhub-prod Supabase settings]
    A2 --> A3[A3 make cf-prod-resources]
    A3 --> A4[A4 PR: prod KV/D1 ids + IndexNow key]
    A1 --> A5[A5 Prod deploy token]
    A1 --> A6[A6 Turnstile widget]
    A5 --> A7[A7 GitHub production environment]
    A6 --> A7
    A1 --> A8[A8 Search Console TXT]
    A1 --> A9[A9 privacy@ address]
    A1 --> A10[A10 Quota alert on Sasi's account]
    A1 --> A11[A11 Backups green]
  end
  subgraph B["B. v0.1.0 bring-up"]
    B1[B1 Release: minor] --> B2[B2 Approve production]
    B2 --> B3[B3 TURNSTILE_SECRET]
    B3 --> B4[B4 Warm + smoke test]
  end
  subgraph C["C. Make prod usable"]
    C1[C1 Admins] --> C2[C2 Landing intros + events]
    C3[C3 LinkedIn prod]
    C4[C4 Google branding]
    C5[C5 Sitemap + Tharindu in Search Console]
    C6[C6 UptimeRobot]
    C7[C7 storage-cleanup env]
    C8[C8 Restore drill]
    C9[C9 Bot settings on the zone]
    C10[C10 Status emails]
  end
  subgraph D["D. v1.0.0 T1 launch"]
    D1[D1 Launch gate checklist] --> D2[D2 Repo visibility + tag ruleset]
    D2 --> D3[D3 Release: major]
  end
  A4 --> B1
  A7 --> B1
  A2 --> B1
  B4 --> C1
  B4 --> C3
  C8 --> D1
  C2 --> D1
  D3 --> E[E. Ongoing: release.md]
```

## What a release does

So you know what each setting below feeds (`.github/workflows/release.yml`, details in
`docs/runbooks/release.md`). You start it from **Actions > Release > Run workflow** on `main`
with a bump (`patch`, `minor`, `major`), or `make release BUMP=minor` with the GitHub CLI.

1. `prepare`: refuses unless this exact commit of `main` passed staging (CI, "Deploy staging" and
   Cloudflare's "Workers Builds: techhub-dev" check) and `wrangler.jsonc` has no `TODO_PROD_*`.
   Computes `vX.Y.Z` from the last tag (none yet: `minor` gives `v0.1.0`) and lists the commits and
   migrations in the run summary.
2. `deploy` waits for the lead's approval on the `production` environment, checks every secret and
   variable is set, then `make prod-config-check`, an **encrypted backup of prod**
   (`scripts/db-backup.sh`, artifact `techhub-prod-pre-vX.Y.Z-<time>`), migrations to
   `techhub-prod` (`supabase db push`), `make build-worker`, `make bundle-scan`, `make worker-size`,
   and `make deploy-prod` (`opennextjs-cloudflare deploy --env prod`: fills the prod KV cache, then
   `wrangler deploy` creates or updates Worker `techhub` and attaches `techhub.exposition.lk`).
3. `publish`, only after a successful deploy: tags the commit `vX.Y.Z` and creates the GitHub
   Release with notes from the PR titles since the last tag.

Staging is the dev environment (`techhub-dev` Worker and database); the `dev` GitHub environment's
`SUPABASE_DB_URL` is what lets "Deploy staging" migrate it on every merge.

---

## A. Before the first release

### A0. Ask Sasi (or check his dashboard) [Lead]

You already have Administrator on his account. Find out:

- **Other Workers or Pages in his account.** Workers Free's 100,000 requests/day and 1,000 KV
  writes/day are per account and shared with Techhub (`docs/setup-accounts.md` §6).
- **Does `exposition.lk` receive email?** DNS > Records, any `MX` record. This decides A9.
- **No existing `techhub` record** in DNS > Records (A, AAAA or CNAME). If there is one, the custom
  domain can't attach; delete it only after confirming with Sasi that nothing uses it.
- Don't change the zone's SSL/TLS mode. The custom domain gets its own certificate.

### A1. 2FA [Lead]

Security key or passkey on your Cloudflare login, GitHub, Supabase and the Google account that owns
the Google Cloud project (SEC-11). You hold prod from here on.

### A2. Check `techhub-prod` in Supabase [Lead]

The project exists but has never been migrated. In its dashboard:

| Where | Value |
|---|---|
| Region / version | Mumbai `ap-south-1`, Postgres 17 (same as dev) |
| Settings > API > Max rows | `100` (SEC-12) |
| Settings > API > Exposed schemas | `public`, `graphql_public` only (matches `supabase/config.jsonc`) |
| Auth > Sign In / Providers | Email **off**; "Allow new users to sign up" **on**; manual linking **off**; anonymous sign-ins **off** |
| Auth > Providers > Google | the `techhub-prod` Google client id and secret (`docs/setup-accounts.md`, Google OAuth). Its authorized redirect URI is `https://<prod-ref>.supabase.co/auth/v1/callback` |
| Auth > URL Configuration | Site URL `https://techhub.exposition.lk`; Redirect URLs exactly `https://techhub.exposition.lk/auth/callback`. No wildcards |
| Auth > Sessions / tokens | JWT expiry 3600, refresh token rotation on, reuse interval 10 (matches `supabase/config.jsonc`) |

Don't create tables, buckets or roles by hand: the migrations create them all, including the
`event-covers` and `page-logos` buckets and the `storage_cleanup` role, on the first release.

Copy the **Session pooler** connection string (Connect > Session pooler, port 5432) into Infisical
`prod` if it isn't there. Not the direct `db.<ref>.supabase.co` host: GitHub runners have no IPv6.

### A3. Create the prod KV and D1 in Sasi's account [Lead]

From a clean, up-to-date checkout of `main` on your machine:

```sh
pnpm exec wrangler login                 # browser sign-in as yourself
pnpm exec wrangler whoami                # lists both accounts with their ids; note Sasi's
CLOUDFLARE_ACCOUNT_ID=<sasi-account-id> make cf-prod-resources
```

It prints a KV namespace `id` and a D1 `database_id`. They are not secrets.

### A4. PR: prod ids and IndexNow key [PR, Lead merges]

One PR, `chore: prod cache ids and IndexNow key`, editing `env.prod` in `wrangler.jsonc`:

1. Replace `TODO_PROD_KV_ID` and `TODO_PROD_D1_ID` with the ids from A3.
2. Generate an IndexNow key with `openssl rand -hex 16` and add it to `env.prod.vars`:
   ```jsonc
   "vars": { "APP_ENV": "production", "INDEXNOW_KEY": "<32 hex chars>" }
   ```
   The key is public by design (served at `/<key>.txt`). It must live in `wrangler.jsonc`, not in
   the dashboard: every `wrangler deploy` replaces the Worker's plain-text variables with the ones in
   the config, so a dashboard-only variable disappears on the next release. Secrets
   (`TURNSTILE_SECRET`) are kept across deploys.
3. `make check` passes; merge. Until this is on `main`, Release stops in `prepare`.

Then delete the never-used `techhub-prod-opennext-cache` KV and `techhub-prod-tag-cache` D1 in
**our** account (created 2026-12-02), so nobody points at them by mistake.

### A5. Prod deploy token [Lead]

Cloudflare > My Profile > API Tokens > Create Token > template **Edit Cloudflare Workers**:

- Name `techhub-prod-deploy`.
- Add **Account > Workers KV Storage > Edit** and **Account > D1 > Edit**.
- Account Resources: **Sasi's account only**. Zone Resources: **`exposition.lk` only**.
- Copy it once, straight into A7.

It is your user token (Administrator can't create account-owned tokens). If you are ever removed
from Sasi's account, prod deploys stop until a new token is set.

### A6. Turnstile widget [Lead]

In **our** account: Turnstile > Add widget, Managed mode, hostname `techhub.exposition.lk`. The site
key goes into A7; keep the secret for B3 (Infisical `prod`).

### A7. GitHub `production` environment [Lead]

Settings > Environments > `production` (create it if missing):

- **Required reviewers:** the lead. **Deployment branches and tags:** Selected, add **branch**
  `main` (Release and Seed import run on `main`; remove any old `v*` tag rule).
- **Secrets:**

  | Name | Value |
  |---|---|
  | `CLOUDFLARE_ACCOUNT_ID` | Sasi's account id |
  | `CLOUDFLARE_API_TOKEN` | `techhub-prod-deploy` (A5) |
  | `SUPABASE_DB_URL` | `techhub-prod` Session pooler URL (A2) |

- **Variables** (public, inlined into the build):

  | Name | Value |
  |---|---|
  | `NEXT_PUBLIC_SUPABASE_URL` | `https://<prod-ref>.supabase.co` |
  | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | prod publishable key |
  | `NEXT_PUBLIC_SITE_URL` | `https://techhub.exposition.lk` (exactly; anything else makes every page `noindex`, `src/lib/robots-headers.ts`) |
  | `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | site key from A6 |
  | `BACKUP_AGE_RECIPIENT` | the same `age1...` public key as the `backup` environment (pre-release backup) |

`preview` keeps our account id and token. Never copy values between the two.

### A8. Search Console domain property [Lead]

Search Console > Add property > **Domain** `exposition.lk`, signed in with the Google account that
owns the Google Cloud project. In Sasi's DNS add the TXT record it shows (name `@`, value
`google-site-verification=...`), then Verify. Verifying the domain covers `techhub.` and is what
Google brand verification (C4) checks.

### A9. `privacy@exposition.lk` (FR-LEGAL-2) [Lead]

Needed before LinkedIn's prod app (C3) and Google branding (C4).

- **`exposition.lk` already has MX records (A0):** do **not** enable Email Routing; it replaces the
  MX records and breaks Exposition's mail. Ask whoever runs that mail to add `privacy@` as an alias
  or group forwarding to the team inbox.
- **No MX records:** Email > Email Routing on `exposition.lk` > Enable (adds MX and SPF) >
  Destination addresses: the team inbox (confirm its email) > Routing rules: custom address
  `privacy` > send to that inbox. Send a test mail.

### A10. Point the quota alert at Sasi's account [Lead]

`docs/runbooks/monitoring.md`, "Quota and CPU alert": a custom token with only **Account > Account
Analytics > Read** on Sasi's account. In the `monitoring` environment set `CF_ANALYTICS_TOKEN` to it
and `CLOUDFLARE_ACCOUNT_ID` to Sasi's id. Actions > Usage alert > Run workflow with `alert_pct` = `0`:
expect a red run and an `[ops-alert] TEST` issue; close it. From now on dev's quota is not watched.

### A11. Backups are green [Lead]

The `backup` environment already points at prod (first green run 2026-12-05). Check it has secret
`SUPABASE_DB_URL` (prod Session pooler) and variables `BACKUP_AGE_RECIPIENT` and `SUPABASE_URL`
(prod project URL; `Backup Storage` skips without it). Actions > Backup and Backup Storage: the last
runs are green. Before the first release the dump is near-empty; that's fine.

---

## B. `v0.1.0`: production bring-up

No announcement. The team checks prod.

### B1. Start the release [Lead]

Check staging first: on `main`'s latest commit, CI, "Deploy staging" and "Workers Builds:
techhub-dev" are green, and `https://techhub-dev.techhub-exposition.workers.dev` works.

**Actions > Release > Run workflow**, branch `main`, bump **`minor`** (no tag exists yet, so this
is `v0.1.0`). Or `make release BUMP=minor`. When `prepare` finishes, read its summary: it lists
every migration (all of `supabase/migrations/`, since this is the first release).

### B2. Approve and watch [Lead, CI]

The run > **Review deployments** > approve `production`. The first run backs up the near-empty
`techhub-prod`, migrates it, creates the `techhub` Worker and attaches the domain (DNS record and
certificate can take a few minutes after the job ends). `publish` then tags the commit `v0.1.0`
and creates the GitHub Release.

`techhub-prod` has no app tables before this run; that is expected. The backup step handles it
(the nightly backup has run green against the empty prod since 2026-12-05, warning "no
public.events table yet"), and `supabase db push` applies every migration in order from empty,
the same way CI's "Database lint and pgTAP" job does on every PR. The same migrations already run
on hosted Supabase via staging (`techhub-dev`), including the `pg_cron` and `pg_net` extensions.

If it fails, see [Troubleshooting](#troubleshooting) and "If a run fails" in `release.md`. No tag is
made until the deploy succeeds, so running Release again gives the same version.

### B3. Turnstile secret on the prod Worker [Lead]

The Worker exists only after B2. From your machine, logged in as in A3:

```sh
CLOUDFLARE_ACCOUNT_ID=<sasi-account-id> pnpm exec wrangler secret put TURNSTILE_SECRET --env prod
```

Paste the A6 secret at the prompt (not on the command line). Until this is set every event
submission is rejected (fails closed). It survives later deploys.

### B4. Warm and smoke test [Lead]

Every release starts prod's cache cold, and cold requests can exceed Workers Free's 10 ms CPU
(error 1102, `docs/decisions/0003-workers-free-cpu.md`). Warm it first:

```sh
make warm-preview URL=https://techhub.exposition.lk
```

Then check, in a private window:

- [ ] `https://techhub.exposition.lk/` loads with the padlock; `/e/...`, `/pages`, `/calendar` load.
- [ ] Google sign-in returns to the site, signed in.
- [ ] `/privacy`, `/terms`, `/guidelines`, `/robots.txt`, `/sitemap.xml` load.
- [ ] `curl -sI https://techhub.exposition.lk/ | grep -i x-robots-tag` prints **nothing** (prod is
      indexable; dev and previews say `noindex`).
- [ ] `curl -s https://techhub.exposition.lk/<indexnow-key>.txt` prints the key.
- [ ] Workers & Pages > `techhub` (Sasi's account) > Settings > Domains & Routes shows only
      `techhub.exposition.lk`, no `workers.dev` or preview URL (`workers_dev` and `preview_urls` are off).

The submission/Turnstile check waits for C1 (only admins and organisers can create pages and
submit events now).

---

## C. Make prod usable

These can run in parallel after B4.

### C1. Admins (FR-ADM-9) [Lead]

Roshini and Kavinda sign in on prod once with Google. Then, in the `techhub-prod` SQL Editor:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users
where email in ('<roshini-google-email>', '<kavinda-google-email>');
```

They turn on Google 2-Step Verification with a passkey or security key. There is no seed admin in
prod (`make db-seed-dev` refuses prod). The lead is not an admin by design
(`docs/setup-accounts.md`, "Who has access to what"); if you decide to be one, grant yourself the
same way, but that is a change to that table.

Then test a submission end to end: an admin creates a page, submits an event from it, Turnstile
passes, it shows on the admin queue, approve it, it appears on `/`.

### C2. Content [Admins, PR + Lead]

- **Landing intros (#99):** Roshini/Kavinda copy Tharindu's intros from dev into prod via the admin UI.
- **Organisers:** they approve organiser requests at Admin > Organisers (FR-ORG-1..5); organisers'
  pages still need page approval.
- **Real events in bulk (FR-SEED-2):** a PR adds a reviewed CSV under `seed-data/prod/` (same
  columns as `seed-data/dev/`; intake sheet `templates/techhub-event-intake.xlsx`, tab Import CSV).
  After it merges: Actions > Seed import > Run workflow, `file` = the CSV path, `by` = an admin's
  profile uuid (`select user_id from public.user_roles where role = 'admin';` in the prod SQL
  Editor; profile id = auth user id). New `host_page` handles become approved pages owned by that admin. It runs in the
  `production` environment, so it waits for your approval. Re-runs skip rows already imported.
  Use the shared Techhub admin account as `by`, and give every row a `host_page`: see
  `docs/runbooks/seed-handover.md` for the "Added by Techhub" label and handing pages to organisers.
  Imports write straight to Postgres, so cached pages refresh within an hour unless
  `REVALIDATE_SECRET` is set (Worker secret + `production` environment secret, same value,
  `docs/setup-accounts.md`); then the run refreshes them itself and logs "refreshed cached pages".

### C3. LinkedIn sign-in in prod [Lead]

`docs/runbooks/linkedin-login.md` step 7: prod app privacy URL
`https://techhub.exposition.lk/privacy`, the single redirect URL
`https://<prod-ref>.supabase.co/auth/v1/callback`, page verification by an Exposition page super
admin, then enable LinkedIn (OIDC) in `techhub-prod` with the prod app's credentials. Needs A9 and B4.
Check only Google and LinkedIn are enabled in prod.

### C4. Google branding and verification [Lead]

Google Auth Platform (prod client's project) > Branding: home page `https://techhub.exposition.lk`,
privacy policy `https://techhub.exposition.lk/privacy`, terms `https://techhub.exposition.lk/terms`,
authorized domains include `exposition.lk`. Submit for brand verification (free). Until it passes,
the consent screen says "continue to `<ref>.supabase.co`".

### C5. Search Console and Bing [Lead]

Search Console (`exposition.lk` property from A8): Sitemaps > submit
`https://techhub.exposition.lk/sitemap.xml`. Settings > Users and permissions > add Tharindu (#100).
Bing Webmaster Tools: import from Search Console (`docs/runbooks/search-console.md`).

### C6. UptimeRobot (NFR-REL-5) [Lead]

`docs/runbooks/monitoring.md`, "Uptime check on `/`": free HTTP(s) monitor on
`https://techhub.exposition.lk/`, 5-minute interval, every teammate as an alert contact, and the
one-off 404 test.

### C7. `storage-cleanup` environment (NFR-COST-3) [Lead]

In the `techhub-prod` SQL Editor (generate the password locally, e.g. `openssl rand -base64 32`,
and keep it in Infisical `prod`):

```sql
alter role storage_cleanup with password '<long random>';
```

Settings > Environments > New `storage-cleanup`:

- Deployment branches: **Selected branches**, `main` only. No required reviewer.
- Secret `SUPABASE_DB_URL`: the Session pooler URL with user `storage_cleanup.<prod-ref>` and that
  password (not the `postgres` user).
- Secret `SUPABASE_SERVICE_ROLE_KEY`: prod service-role (secret) key.
- Variable `NEXT_PUBLIC_SUPABASE_URL`: `https://<prod-ref>.supabase.co`.

Actions > Cleanup orphaned covers > Run workflow once; expect green.

### C8. Restore drill (NFR-REL-2) [Lead]

After some real data exists, on your machine (needs Docker, `age`, `psql`):

```sh
make db-start
make db-restore-test FILE=techhub-prod-<time>.tar.gz.age AGE_IDENTITY=path/to/techhub-backup.key
make db-reset        # drop the prod data afterwards, and delete the downloaded files
```

Download the artifact from a green Backup run taken after the last migration. Compare counts with
prod and add a row to the log in `docs/runbooks/backup-restore.md` (PR).

### C9. Keep search bots allowed on the zone (FR-SEO-18) [Lead]

In Sasi's `exposition.lk` zone: Security > Bots, Bot Fight Mode must not challenge verified bots;
any WAF or rate-limit rule that could match `techhub.exposition.lk` gets `and not cf.client.bot`.
Don't put Cloudflare Access in front of prod. Details: `docs/runbooks/seo-crawling.md`.

### C10. Status emails (Resend) [Lead]

`docs/runbooks/status-emails.md`: verify the sending domain in Resend with DNS records in Sasi's
`exposition.lk` zone, then add the `resend_api_key` secret in `techhub-prod` > Vault. Without it,
approval emails stay queued and are deleted after 30 days.

---

## D. `v1.0.0`: the T1 launch

### D1. Launch gate [Lead]

All true before tagging:

- [ ] B4 smoke test passes on the commit you are about to tag (check dev too).
- [ ] At least one admin can approve events and pages in prod (C1); C2 content is in.
- [x] Legal copy reviewed by the lead: `/privacy`, `/terms`, `/guidelines` (NFR-PRIV-4, #38).
- [x] `privacy@exposition.lk` delivers (A9).
- [ ] Backups green for 3 consecutive days (NFR-REL-1) and the restore drill logged (C8).
- [ ] UptimeRobot and the quota alert are live (A10, C6); status emails send (C10).
- [x] LinkedIn works in prod, or you decide to launch Google-only and say so (C3).
- [ ] Workers Logs in Sasi's account: `exceededCpu` (1102) rate since `v0.1.0` is one you accept
      (Workers Free decision, 2026-12-13).

### D2. Repository visibility and tag protection [Lead]

The repo went public to stay inside the free Actions minutes; the plan was to make it private again
at launch. Decide with these costs in view:

| | Stay public | Make private |
|---|---|---|
| Actions minutes | Unlimited on standard runners | 2,000/month; you were at 90% before going public |
| `v*` tag ruleset | Free | Needs a paid plan for an org repo; the `production` reviewer stays the only gate |
| Exposure | Code and history visible; the 2026-12-09 audit found no secrets | Forks made while public stay public; commit author emails already exposed |

If staying public: Settings > Rules > Rulesets > New tag ruleset, target `v*`, restrict creations,
updates and deletions, bypass list: the lead and GitHub Actions, which creates the tag
(`docs/runbooks/release.md`). If going private:
Settings > General > Danger Zone > Change visibility, and expect to trim previews or e2e to fit the
minutes.

### D3. Cut `v1.0.0` [Lead]

Actions > Release > Run workflow on `main`, bump **`major`** (`v0.x` → `v1.0.0`). Approve
`production` as in B2, warm and smoke test as in B4. Then announce.

---

## E. After launch: versioned releases

Every production change after `v1.0.0` follows `docs/runbooks/release.md`:

- Staging (dev) gets every merge to `main`; production gets a **weekly release on Thursdays**, plus
  hotfixes any day. Actions > Release with `patch`, `minor` or `major`.
- Semantic versioning: `patch` = fixes only, `minor` = new features or additive migrations,
  `major` = breaking change for users or the database. Tags are created by the workflow only,
  never by hand, and never moved or reused.
- Every release takes an encrypted backup right before migrating. Migrations run **before** the
  new Worker goes live; anything that drops or renames something the live Worker reads ships in
  two releases.
- Rollback: Worker-only via Cloudflare (Sasi's account) > `techhub` > Deployments > previous version
  > Rollback; migrations are fixed forward. Data loss: `docs/runbooks/backup-restore.md`.
- After each release: `make warm-preview URL=https://techhub.exposition.lk`, then the B4 checks.
- Each release resets prod's KV cache (keys include the build id), which costs KV writes from the
  1,000/day shared in Sasi's account.
- Supabase Free pauses an inactive project after a week; real traffic and the nightly backup should
  keep prod awake. Watch for the pause warning email.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Release `prepare`: "has not passed staging" | CI, Deploy staging or Cloudflare's techhub-dev build is red or still running on that commit. Wait or fix, then run Release again. |
| Release `prepare`: "env.prod KV/D1 ids ... still TODO" | A4 not merged. |
| Release `deploy`: "The production environment is missing: ..." | Add the named secrets or variables (A7). Nothing was changed. |
| Release waits forever / "not allowed to deploy to production" | The environment's deployment rule still says tag `v*`; change it to branch `main` (A7). |
| Release `publish` fails after a good deploy | A tag ruleset without GitHub Actions in its bypass list (D2). Fix it and re-run `publish`. |
| "CLOUDFLARE_ACCOUNT_ID (the exposition.lk account) is not set" | A7 secret missing. |
| `supabase db push` can't connect | Used the direct `db.<ref>` host (IPv6). Use the Session pooler URL. |
| `wrangler deploy` authentication error (10000) or "custom domain" error | Token scope (A5): account must be Sasi's, zone `exposition.lk`. If the domain still won't attach, add **Zone > DNS > Edit** on `exposition.lk` to the token, and check A0 (no existing `techhub` record). |
| Site loads but every page is `noindex` | `NEXT_PUBLIC_SITE_URL` is not exactly `https://techhub.exposition.lk` (A7). Fix the variable and release a PATCH. |
| Google sign-in ends on an error or on dev | Supabase URL Configuration (A2) or the Google client's redirect URI. |
| Every event submission is rejected | `TURNSTILE_SECRET` not set (B3) or widget hostname wrong (A6). |
| Error 1102 pages | Cold Worker on Workers Free. Run the warm step; see `docs/runbooks/monitoring.md`. |
| Error 1027 | Daily request quota of Sasi's account used up; resets 00:00 UTC (05:30 Colombo). |
