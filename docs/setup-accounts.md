# Accounts and settings to create

Everything below is free tier. Nobody pastes keys into chat or into a coding agent; values go
straight into the Supabase dashboard, Cloudflare dashboard or GitHub environment settings.

Turn on 2FA (passkey or security key) for every account before adding team members (SEC-11).

## Supabase (2 projects, SEC-6)

Organization **Techhub** (Free plan). Two projects, both **Mumbai (`ap-south-1`)**, Postgres 17:

| | Dev | Production |
|---|---|---|
| Project | `techhub-dev` (ref `iwyeyeupaaclvgndlhaw`) | `techhub-prod` |
| Who has dashboard access | lead and dev team | lead and Oshan only |
| Migrations | applied by hand, see [Migrations on the dev project](#migrations-on-the-dev-project) | applied at cutover, then by the `v*` tag pipeline |

1. Project-creation options: **no** Supabase GitHub integration; **auto-grant API access to new
   tables OFF** (grants are explicit in migrations); **auto-enable RLS ON**.
2. Auth > Sign In / Providers:
   - Enable Google and LinkedIn (OIDC). **Disable the Email provider.** Leave
     "Allow manual linking" off.
   - Keep **"Allow new users to sign up" ON.** Turning it off also blocks first-time Google sign-ins
     (`Signups not allowed for this instance`). Disabling the Email provider is what stops
     password/magic-link sign-ups.
3. Auth > URL Configuration
   - dev: Site URL `http://localhost:3000`; Redirect URLs `http://localhost:3000/**` and
     `https://techhub-dev.techhub-exposition.workers.dev/**` (add `http://localhost:8787/**` if you
     test `make preview` against dev). Wildcards are for dev only. Never a bare `*.workers.dev`.
   - prod: Site URL `https://techhub.exposition.lk`; Redirect URLs exactly
     `https://techhub.exposition.lk/auth/callback`. No wildcards.
4. Settings > API: Max rows 100 (SEC-12).
5. Each project's URL and publishable key are public; they go in the Cloudflare build variables.
   Dev values reach developers from the lead **in person** (not through Infisical). Prod values live
   in Infisical `prod` only. The database password / connection string is secret: the lead hands
   out the dev one in person to whoever applies migrations; the prod one lives only in Infisical
   `prod` and the GitHub `production` environment.

### Migrations on the dev project

Merging to `main` does **not** apply migrations today. `deploy.yml` would run `supabase db push`
for dev, but it skips until the `dev` GitHub environment has a `SUPABASE_DB_URL` secret (the
2026-12-02 run on `main` skipped every step). Until that secret exists, whoever merges a migration
applies it from their machine (there is no Makefile target for this):

```sh
pnpm exec supabase link --project-ref iwyeyeupaaclvgndlhaw   # asks for the dev DB password
pnpm exec supabase db push                                    # dry run first: add --dry-run
```

Never `link` to the prod project from a laptop. Prod is migrated once at cutover and afterwards
only by the `v*` tag pipeline. Coding agents never run `db push` (AGENTS.md rule 10: read-only).

### Seed data on the dev project

`make db-seed-dev` fills `techhub-dev` with test data: the synthetic fixtures in
`supabase/seed.sql` (FR-SEED-4: every type, subtype, topic and status, plus an XSS fixture) and the
real events in `seed-data/dev/*.csv` (imported through `scripts/seed-import.ts`, FR-SEED-2). A human
runs it with the dev connection string from the lead; coding agents never do (AGENTS.md rule 10).

```sh
export SUPABASE_DB_URL='postgresql://postgres.iwyeyeupaaclvgndlhaw:<dev-password>@<pooler-host>:5432/postgres'
make db-seed-dev   # shows a dry run, asks y/N, then pushes migrations + seed.sql and imports the CSVs
```

- It refuses any URL that isn't the dev project, so it can't plant the synthetic admin in prod.
- It also applies pending migrations (same as `db push`).
- The CLI runs `seed.sql` once per content hash. If `seed.sql` changes later, the CLI only updates
  the stored hash; the new rows don't reach dev. Its dates are relative to the day it ran, so the
  "upcoming" fixtures become past events after about six weeks.
- The CSV import skips rows whose title and start time already exist, so re-running is safe and
  new rows appended to a CSV get imported.
- `seed-admin@example.com` holds the admin role on dev. It has no password or identity, and nobody
  can verify an `example.com` address, so Google identity linking can't attach to it. Keep seed
  emails on `example.com`.
- If a real dev user already has a seeded handle (`nimali`, `kasun`, `colombo_devs`, ...), the seed
  fails and rolls back whole.

### Admins (FR-ADM-9, SEC-11)

Admins are Roshini and Kavinda (OC, not the dev team). They get no Supabase, Cloudflare,
Infisical or GitHub access.

1. They sign in to Techhub once with Google, which creates their `auth.users` row.
2. The lead grants the role in the SQL Editor (no UI or RPC writes `user_roles`):
   ```sql
   insert into public.user_roles (user_id, role)
   select id, 'admin' from auth.users where email = '<their-google-email>';
   ```
3. They turn on Google 2-Step Verification with a passkey or security key on that Google account.

## Google OAuth (FR-AUTH-11)

Google Cloud > **Google Auth Platform**:

- Audience: **External**, publishing status **In production** (Testing caps users and expires
  refresh tokens).
- Data access (scopes): `openid`, `email`, `profile` only.
- Branding > Authorized domains: each project's own `<ref>.supabase.co` (bare `supabase.co` is
  rejected) and `exposition.lk`.
- Clients: two **Web application** clients, `techhub-dev` and `techhub-prod`. Authorized redirect
  URI: `https://<ref>.supabase.co/auth/v1/callback` of the matching project. The dev client also
  takes `http://127.0.0.1:54321/auth/v1/callback` for local Supabase.
- Paste each client's ID and secret into the matching Supabase project (Auth > Providers > Google).
  `invalid client` in the Supabase Auth logs means the ID and secret don't match (wrong client or
  stale secret).

The consent screen currently says "continue to `<ref>.supabase.co`". Google brand verification
(free) replaces that with the app name once `techhub.exposition.lk`, `/privacy` and `/terms` are
live. A Supabase custom domain (about $35/month) was rejected on cost.

## LinkedIn OIDC (FR-AUTH-11)

Two apps (`Techhub (dev)`, `Techhub`) created from a team member's own LinkedIn account, associated
with and verified by the Exposition company page, product "Sign In with LinkedIn using OpenID
Connect" only, redirect URL `https://<ref>.supabase.co/auth/v1/callback` of the matching project.
Full steps and tests: `docs/runbooks/linkedin-login.md`.

## Cloudflare

No payment card is needed. Everything below is on Workers Free: KV, D1 and SQLite-backed Durable
Objects are included; R2 is **not used** because enabling it asks for a card
(see `docs/decisions/0002-kv-incremental-cache.md`).

Two Workers, both defined in `wrangler.jsonc`, in **two Cloudflare accounts**:

| | Dev | Production |
|---|---|---|
| Cloudflare account | ours (`techhub-exposition`) | Sasi's, which owns the `exposition.lk` zone (§8) |
| Worker name | `techhub-dev` (top level of `wrangler.jsonc`) | `techhub` (`env.prod`) |
| Deployed by | Cloudflare Workers Build, every push to `main` | GitHub Actions `deploy.yml`, `v*` tag only |
| URL | `https://techhub-dev.techhub-exposition.workers.dev` (public until Access is enabled, see §6) | `https://techhub.exposition.lk` |
| Supabase | `techhub-dev` | `techhub-prod` |
| KV (incremental cache) | `techhub-dev-opennext-cache` | `techhub-prod-opennext-cache` (in Sasi's account) |
| D1 (tag cache) | `techhub-dev-tag-cache` | `techhub-prod-tag-cache` (in Sasi's account) |
| Durable Object (revalidation queue) | created by the deploy | created by the deploy |

PR Worker Previews are versions of `techhub-dev` and reuse the dev KV (under the `preview` key
prefix) and dev D1, so they never touch production resources (ENV-4).

### 1. Account and zone

Account subdomain `techhub-exposition` (so Workers are `<name>.techhub-exposition.workers.dev`).
Workers Free plan, no payment card. If a card is ever needed (R2, Workers Paid), it should be an
Exposition organization card on the owner account, not a personal one.

The `exposition.lk` zone is **not** in this account: it is in Sasi's. A Workers Custom Domain
only works when the Worker and the zone are in the same account, and delegating just
`techhub.exposition.lk` to our account as its own zone needs Enterprise. So production deploys into
Sasi's account (§8). Dev and PR previews stay here.

### 2. Create the cache resources (once)

KV and D1 are not auto-provisioned in practice: `opennextjs-cloudflare deploy` writes to them
*before* `wrangler deploy` runs, so they must exist and their ids must be in `wrangler.jsonc`.
Ids are not secrets; commit them.

Dashboard: **Storage & Databases > Workers KV > Create** and **Storage & Databases > D1 > Create**.
Or, logged in with `pnpm exec wrangler login`:

```sh
pnpm exec wrangler kv namespace create techhub-dev-opennext-cache
pnpm exec wrangler d1 create techhub-dev-tag-cache
```

The dev ones were created on 2026-12-02 and their ids are in `wrangler.jsonc` (twice: top level and
`previews`). If you ever recreate one, update its id there.

The prod ones must live in Sasi's account, so they are created with `make cf-prod-resources` (§8)
and `env.prod` holds `TODO_PROD_*` placeholders until then. `make prod-config-check` (run by the
deploy before migrations) fails while a placeholder is left. The prod KV and D1 created in **our**
account on 2026-12-02 were never used: delete them once §8 is done.

The D1 `revalidations` table is created by the deploy itself.

### 3. Dev Worker: Workers Build (git-connected)

The Worker connected to the repository **must be named `techhub-dev`**, matching the top-level
`name`. If you connected a Worker called `techhub`, disconnect it (Settings > Build > Disconnect)
and delete it if it never served traffic, then **Workers & Pages > Create > Import a repository**
with the name `techhub-dev`. `techhub` is reserved for production.

Worker `techhub-dev` > **Settings > Build**:

| Setting | Value |
|---|---|
| Git branch (production branch) | `main` |
| Build command | `pnpm exec opennextjs-cloudflare build` |
| Deploy command | `pnpm exec opennextjs-cloudflare deploy --env=""` |
| Builds for non-production branches | Off (PR previews come from `preview.yml`) |
| Preview URLs (Domains & Routes) | On (matches `"preview_urls": true`; PR previews need it) |
| Root directory | `/` |

`--env=""` explicitly selects the top-level (dev) config. Do not use `--env prod` here.

**Settings > Build > Variables and secrets** (build-time; `NEXT_PUBLIC_*` values are inlined into
the bundle, so they must be set here, not only as runtime vars). All are **dev** values, public,
and stored as **plain text**:

- `NEXT_PUBLIC_SUPABASE_URL` = the `techhub-dev` project URL
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = the `techhub-dev` publishable key
- `NEXT_PUBLIC_SITE_URL` = `https://techhub-dev.techhub-exposition.workers.dev` (https, no
  trailing slash)
- `NEXT_TELEMETRY_DISABLED` = `1`
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY` = `1x00000000000000000000AA` (Cloudflare's always-passes test key; see §7)

Never put a Supabase secret key, a `service_role` key or a prod value here, or anywhere in Cloudflare
(the only runtime secret is `TURNSTILE_SECRET`, §7).

**Settings > Domains & Routes > workers.dev**: enable Cloudflare Access so only the team can open
dev (ENV-6), once Access is available (§6; deferred for now). Add the same URL to the dev Supabase redirect list (above).

### 4. Production Worker

Never deployed from the dashboard or a laptop. The `v*` tag pipeline runs `make deploy-prod`
(`opennextjs-cloudflare deploy --env prod`) against the account in the `production` environment's
`CLOUDFLARE_ACCOUNT_ID` (Sasi's). It creates the `techhub` Worker on its first run and attaches
`techhub.exposition.lk` as a custom domain, which also creates the DNS record and certificate.

### 5. API token for CI

Two tokens, one per account. Each: "Edit Cloudflare Workers" template, plus **Workers KV Storage:
Edit** and **D1: Edit** (the deploy writes the prebuilt pages to KV and creates the D1 table).

| Token | Account Resources | Zone Resources | GitHub environment |
|---|---|---|---|
| `techhub-preview-ci` | ours only | none needed | `preview` |
| `techhub-prod-deploy` | Sasi's account only | `exposition.lk` only (Workers Routes: Edit, for the custom domain) | `production` |

Never one token across both accounts: a leaked preview token must not reach production.

### 6. Access and alerts

1. Cloudflare Access (Zero Trust, free to 50 users) is **deferred**: activating Zero Trust needs
   a payment card on the account, which we can't add yet. Until then `techhub-dev` and every PR
   preview are **publicly reachable** by anyone with the URL. They send
   `X-Robots-Tag: noindex, nofollow` (`src/lib/robots-headers.ts`), so search engines skip them,
   but treat dev data as public: no real personal data in dev. Playwright runs against previews
   without Access headers. When a card is available: create applications covering the
   `techhub-dev` workers.dev hostname and the preview hostnames, allowing the team's emails; add
   a service token with a **Service Auth** policy on the same applications, and store its Client
   ID and Secret as `CF_ACCESS_CLIENT_ID` / `CF_ACCESS_CLIENT_SECRET` in the `preview` GitHub
   environment. The e2e job sends them automatically when set.
2. Alerts: Cloudflare's Free notifications can't alert at 70% of daily requests or on CPU-limit
   errors, so `.github/workflows/usage-alert.yml` does (NFR-COST-4), plus an UptimeRobot check on
   `/` (NFR-REL-5). Setup: `docs/runbooks/monitoring.md`. Watch **KV writes**
   in each account's Workers KV metrics: the Free limit is 1,000 writes/day **per account**. Dev and
   previews share ours; prod shares Sasi's with whatever else he runs there. That is why `/` revalidates hourly (`revalidate = 3600`); don't shorten ISR timers.

### 7. Turnstile (FR-SUB-4)

Free, no card. The submission form renders the widget with `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and
the Server Action verifies its token with `TURNSTILE_SECRET` before insert. Missing secret = every
submission is rejected (fails closed).

| | Site key (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`, build-time, public) | Secret (`TURNSTILE_SECRET`, runtime, server-only) |
|---|---|---|
| Local, CI | Cloudflare's always-passes test key `1x00000000000000000000AA` (`.env.example`, `ci.yml`) | test secret `1x0000000000000000000000000000000AA` (`.env.example`) |
| PR previews | test key, hard-coded in `preview.yml` | inherited from the `techhub-dev` Worker (preview versions share its secrets) |
| Dev (`techhub-dev`) | test key, in Workers Build variables (§3) | test secret, Worker **Settings > Variables and secrets** (type Secret) |
| Prod (`techhub`) | real widget's site key, `production` GitHub environment var | real widget's secret: `pnpm exec wrangler secret put TURNSTILE_SECRET --env prod` (lead) |

Create the real widget in **our** account under **Turnstile > Add widget** (Managed mode, hostname
`techhub.exposition.lk`). Turnstile hostnames don't need the zone in the same account, so the
widget stays with us; only `TURNSTILE_SECRET` goes onto the prod Worker in Sasi's account. Test keys on dev are deliberate: dev is not
protected by Turnstile, the Postgres rate limits still apply.

### 8. Production in the exposition.lk account

The lead has **Administrator** on Sasi's account (2026-12-09). That covers Workers, KV, D1, DNS and
Email Routing on `exposition.lk`, so nothing more is needed from him except the answers in step 0.
Administrator can't create tokens owned by the account (that needs Super Administrator), so the
deploy uses a user token of the lead's: if the lead is ever removed from his account, prod deploys
stop until a new token is set.

Do the steps in order. Every value goes straight into a dashboard or GitHub settings, never into
chat or a coding agent.

#### Before the first release

0. **Ask Sasi** (or check in his dashboard):
   - Which other Workers or Pages run in his account: Workers Free's 100,000 requests/day and
     1,000 KV writes/day are per account, shared with Techhub.
   - Whether `exposition.lk` already receives email (DNS > Records, any `MX`). This decides step 8.
   - DNS > Records: there must be **no** existing `techhub` record, or the custom domain can't
     attach. Don't change the zone's SSL/TLS mode: a Workers Custom Domain gets its own certificate.
1. **2FA.** Turn on a security key or passkey on your Cloudflare login: you now hold prod.
2. **Prod cache resources.** Locally, from a clean checkout of `main`:
   ```sh
   pnpm exec wrangler login                       # pick Sasi's account if asked
   pnpm exec wrangler whoami                      # shows both accounts and their ids
   CLOUDFLARE_ACCOUNT_ID=<sasi-account-id> make cf-prod-resources
   ```
   Paste the printed KV `id` and D1 `database_id` over `TODO_PROD_KV_ID` / `TODO_PROD_D1_ID` in
   `env.prod` of `wrangler.jsonc`, open a PR (`chore: prod cache ids`) and merge it. Ids are not
   secrets. Then delete the never-used prod KV and D1 in **our** account (§2).
3. **Prod deploy token.** My Profile > API Tokens > Create Token > "Edit Cloudflare Workers"
   template. Name `techhub-prod-deploy`. Add **Account > Workers KV Storage > Edit** and **Account >
   D1 > Edit**. Account Resources: **Sasi's account only**. Zone Resources: **`exposition.lk` only**.
   Copy it once.
4. **GitHub `production` environment** (Settings > Environments > `production`; create it if
   missing):
   - Required reviewers: the lead. Deployment branches and tags: **Selected**, tag pattern `v*`.
   - Secrets: `CLOUDFLARE_ACCOUNT_ID` = Sasi's account id; `CLOUDFLARE_API_TOKEN` =
     `techhub-prod-deploy`; `SUPABASE_DB_URL` = `techhub-prod` Session pooler URL (from Infisical).
   - Variables: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (prod),
     `NEXT_PUBLIC_SITE_URL` = `https://techhub.exposition.lk`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`
     (step 5).
   - `preview` keeps our account id and token. Never copy values between the two.
5. **Turnstile widget** in **our** account: Turnstile > Add widget, Managed, hostname
   `techhub.exposition.lk`. Site key into `production` (step 4); keep the secret for step 11.
6. **Supabase `techhub-prod`:**
   - Auth > URL Configuration: Site URL `https://techhub.exposition.lk`, Redirect URLs exactly
     `https://techhub.exposition.lk/auth/callback`.
   - Auth > Providers > Google: the `techhub-prod` client id and secret (Google OAuth section).
     Email provider off, "Allow new users to sign up" on. Settings > API: Max rows 100.
7. **Google Search Console:** add a **Domain** property `exposition.lk` with the Google account
   that owns the Google Cloud project. Add its TXT record in Sasi's DNS (name `@`, the
   `google-site-verification=...` value) and click Verify. Verifying the whole domain is what Google
   OAuth brand verification checks, and it covers `techhub.` too.
8. **`privacy@exposition.lk`** (FR-LEGAL-2):
   - Domain **already has MX records**: do **not** enable Email Routing; it replaces the MX records
     and breaks Exposition's existing mail. Ask whoever runs that mail to add `privacy@` as an alias
     or group forwarding to the team inbox.
   - **No MX records**: Email > Email Routing on `exposition.lk` > Enable (it adds its MX and SPF
     records) > Destination addresses: the team inbox (confirm the email it sends) > Routing rules:
     custom address `privacy` > Send to that inbox. Send a test mail.
9. **Quota alert** (`docs/runbooks/monitoring.md`): a token with **Account Analytics: Read** on
   Sasi's account only; in the `monitoring` environment set `CF_ANALYTICS_TOKEN` to it and
   `CLOUDFLARE_ACCOUNT_ID` to Sasi's id. Run the workflow once with `alert_pct` = `0` to test. Dev's
   quota (our account) is no longer watched.

#### First release

10. **Cut `v0.1.0`:** `make release VERSION=0.1.0`, then approve the `production` deployment
    (`docs/runbooks/release.md`). It checks the config, migrates `techhub-prod`, deploys `techhub`,
    attaches `techhub.exposition.lk` (DNS record and certificate, a few minutes) and creates the
    GitHub Release.
11. **Turnstile secret** on the new Worker:
    `CLOUDFLARE_ACCOUNT_ID=<sasi-account-id> pnpm exec wrangler secret put TURNSTILE_SECRET --env prod`.
    Until then prod submissions fail closed.
12. **Smoke test:** `https://techhub.exposition.lk/` loads; Google sign-in returns to it; `/privacy`,
    `/terms`, `/sitemap.xml` load; an event submission passes Turnstile.

#### After the first release

13. **Admins** (FR-ADM-9): Roshini and Kavinda sign in on prod once; grant them in the prod SQL
    Editor (Admins section). They copy Tharindu's landing intros (#99) from dev.
14. **Google Auth Platform > Branding:** home page `https://techhub.exposition.lk`, privacy policy
    `/privacy`, terms `/terms`; `exposition.lk` is already an authorized domain. Submit for brand
    verification (free).
15. **Search Console:** submit `https://techhub.exposition.lk/sitemap.xml`; add Tharindu as a user
    (#100). Bing: import from Search Console (`docs/runbooks/search-console.md`).
16. **UptimeRobot** on `https://techhub.exposition.lk/` (`docs/runbooks/monitoring.md`).
17. **`storage-cleanup` environment:** in the prod SQL Editor
    `alter role storage_cleanup with password '<long random>';`, then create the environment (`main`
    only, no reviewer) with `SUPABASE_DB_URL` = Session pooler URL with user
    `storage_cleanup.<prod-ref>` and that password, `SUPABASE_SERVICE_ROLE_KEY` (prod), and the
    variable `NEXT_PUBLIC_SUPABASE_URL` (prod). Run "Cleanup orphaned covers" once by hand.
18. **Restore drill** once: `make db-restore-test` (`docs/runbooks/backup-restore.md`), and log it.
19. **Tag ruleset** for `v*` (`docs/runbooks/release.md`), once the repo is public.

### Backups (NFR-REL-1)

R2 needs a card, so the nightly prod dump is an `age`-encrypted GitHub Actions artifact kept 35
days (`.github/workflows/backup.yml`). Setup, restore drill and recovery:
`docs/runbooks/backup-restore.md`.

## GitHub (repo settings)

Environments (Settings > Environments):

| Environment | Secrets | Variables |
|---|---|---|
| `preview` | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET` (optional; only once Access is enabled, §6) | dev `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL` (`NEXT_PUBLIC_TURNSTILE_SITE_KEY` is hardcoded in `preview.yml` to Cloudflare's published always-passes test key, not a secret) |
| `dev` | `SUPABASE_DB_URL` (dev), for migrations on `main`. **Not set yet**, so migrations are manual (see above). The dev Worker itself is deployed by Workers Build. | none |
| `backup` | `SUPABASE_DB_URL` (prod, Session pooler) | `BACKUP_AGE_RECIPIENT` (age public key); no required reviewer; `main` only |
| `monitoring` | `CF_ANALYTICS_TOKEN` (Account Analytics: Read only), `CLOUDFLARE_ACCOUNT_ID` (Sasi's once prod is live there, §8) | `ALERT_ASSIGNEES` (GitHub logins); no required reviewer; `main` only. See `docs/runbooks/monitoring.md` |
| `production` | `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` of **Sasi's** account (§8), `SUPABASE_DB_URL` (prod) | prod values; **required reviewer: the lead**; deployment tags `v*` only |
| `storage-cleanup` | `SUPABASE_DB_URL` (prod, `storage_cleanup` role, not the migration owner), `SUPABASE_SERVICE_ROLE_KEY` (prod) | `NEXT_PUBLIC_SUPABASE_URL` (prod); no required reviewer (unattended weekly schedule); deployment branches restricted to `main` only — set under Settings > Environments > storage-cleanup > Deployment branches and tags (or via the REST API: `PUT repos/{owner}/{repo}/environments/storage-cleanup` with `deployment_branch_policy`) |

Security: Dependabot alerts and security updates on; secret scanning and push protection on.

## Who has access to what

| | Dev env values | Infisical prod | Supabase / Cloudflare dashboards | Techhub admin role |
|---|---|---|---|---|
| Lead | yes | yes | dev and prod | no |
| Oshan | yes | yes | dev and prod | no |
| Other developers | from the lead, in person | no | dev only | no |
| Roshini, Kavinda (OC admins) | no | no | no | yes |
| Sasi | no | no | owns the Cloudflare account that hosts prod and `exposition.lk`; the lead is Administrator there | no |

Infisical holds **production** values only. Developers get no Infisical account.

Every account uses 2FA with a passkey or security key (SEC-11).

## Local developer setup

The step-by-step guide for new developers (Windows and Linux) is the "Techhub developer
environment setup" PDF the lead hands out. Summary:

1. Node 22 (`.nvmrc`, via nvm / nvm-windows), `corepack enable` (pnpm is pinned; never npm), GNU
   make, gitleaks. Docker only for local Supabase. On Windows, run `make` from Git Bash.
2. `make install && make hooks`
3. Get environment values, one of:
   - **Against the `techhub-dev` project (usual):** `cp .env.example .env.local` and fill in the dev
     `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, which the lead gives you
     in person. `NEXT_PUBLIC_SITE_URL` is exactly `http://localhost:3000` (no trailing slash, no
     `/**`). Then `make dev`, and restart it after any `.env.local` change. Never put prod values
     in `.env.local`, and never commit it.
   - **Against local Supabase in Docker:** `cp .env.example .env.local`, put the dev Google client
     id and secret in `supabase/.env`, `make db-start`, copy the printed API URL and publishable key
     into `.env.local`, then `make dev`.
4. Open `http://localhost:3000`.

## Pending

- Prod in Sasi's Cloudflare account: §8, steps 0 to 19.
- LinkedIn login: `docs/runbooks/linkedin-login.md` (needs a super admin of the Exposition page).
- Google Search Console and Google brand verification, after the domain, `/privacy` and `/terms`
  are live. Once verification runs, also paste the `/privacy` URL into Google Auth Platform >
  Branding > "Privacy policy link" (FR-LEGAL-1's acceptance: the consent screen shows it).
- `privacy@exposition.lk` (FR-LEGAL-2: takedown requests and page claims): §8 step 7.
- The lead to review `/privacy`, `/terms` and `/guidelines`' actual text before launch
  (NFR-PRIV-4's acceptance): this PR drafts them against the SRS and Sri Lanka PDPA No. 9 of
  2022, but legal copy is reviewed by a human, not self-certified by the agent that wrote it.
- `SUPABASE_DB_URL` in the `dev` GitHub environment, so `main` migrates dev automatically.
- Backups: create the `backup` environment and key pair, then run the restore drill (#13).
