# Accounts and settings to create

Everything below is free tier. Nobody pastes keys into chat or into Claude Code; values go straight
into the Supabase dashboard, Cloudflare dashboard or GitHub environment settings.

Turn on 2FA (passkey or security key) for every account before adding team members (SEC-11).

## Supabase (2 projects, SEC-6)

1. `techhub-dev` and `techhub-prod`, same region (Singapore is closest to Sri Lanka).
2. Each: Auth > Providers: enable Google and LinkedIn (OIDC). Disable Email. Leave "Allow manual
   linking" off.
3. Auth > URL Configuration
   - prod: Site URL `https://techhub.exposition.lk`; Redirect URLs exactly
     `https://techhub.exposition.lk/auth/callback`
   - dev: `http://localhost:3000/**`, `http://localhost:8787/**`, the dev Worker
     `https://techhub-dev.<your-subdomain>.workers.dev/**`, and your own preview pattern
     `https://*-techhub-dev.<your-subdomain>.workers.dev/**`. Never a bare `*.workers.dev`.
4. Settings > API: Max rows 100 (SEC-12).
5. Note each project's URL and publishable key (public) and the database connection string (secret,
   for CI only).

## Google Cloud (OAuth, FR-AUTH-11)

Two OAuth clients ("Web application"), one per environment:
- dev: redirect URI `https://<dev-ref>.supabase.co/auth/v1/callback` and
  `http://127.0.0.1:54321/auth/v1/callback` (local Supabase)
- prod: redirect URI `https://<prod-ref>.supabase.co/auth/v1/callback` only

Consent screen needs the privacy policy and homepage URLs (A-1). Scopes: openid, email, profile.

## LinkedIn

Two apps ("Sign In with LinkedIn using OpenID Connect"), associated with Exposition's company page.
Redirect URLs as for Google.

## Cloudflare

No payment card is needed. Everything below is on Workers Free: KV, D1 and SQLite-backed Durable
Objects are included; R2 is **not used** because enabling it asks for a card
(see `docs/decisions/0002-kv-incremental-cache.md`).

Two Workers, both defined in `wrangler.jsonc`:

| | Dev | Production |
|---|---|---|
| Worker name | `techhub-dev` (top level of `wrangler.jsonc`) | `techhub` (`env.prod`) |
| Deployed by | Cloudflare Workers Build, every push to `main` | GitHub Actions `deploy.yml`, `v*` tag only |
| URL | `https://techhub-dev.<subdomain>.workers.dev` (Access-gated) | `https://techhub.exposition.lk` |
| Supabase | `techhub-dev` | `techhub-prod` |
| KV (incremental cache) | `techhub-dev-opennext-cache` | `techhub-prod-opennext-cache` |
| D1 (tag cache) | `techhub-dev-tag-cache` | `techhub-prod-tag-cache` |
| Durable Object (revalidation queue) | created by the deploy | created by the deploy |

PR Worker Previews are versions of `techhub-dev` and reuse the dev KV (under the `preview` key
prefix) and dev D1, so they never touch production resources (ENV-4).

### 1. Account and zone

Add the `exposition.lk` zone if not already there (DNSSEC on). Workers Free plan.

### 2. Create the cache resources (once)

KV and D1 are not auto-provisioned in practice: `opennextjs-cloudflare deploy` writes to them
*before* `wrangler deploy` runs, so they must exist and their ids must be in `wrangler.jsonc`.
Ids are not secrets; commit them.

Dashboard: **Storage & Databases > Workers KV > Create** and **Storage & Databases > D1 > Create**.
Or, logged in with `pnpm exec wrangler login`:

```sh
pnpm exec wrangler kv namespace create techhub-dev-opennext-cache
pnpm exec wrangler kv namespace create techhub-prod-opennext-cache
pnpm exec wrangler d1 create techhub-dev-tag-cache
pnpm exec wrangler d1 create techhub-prod-tag-cache
```

Replace in `wrangler.jsonc`:

- `REPLACE_WITH_DEV_KV_NAMESPACE_ID` (twice: top level and `previews`) with the dev KV id
- `REPLACE_WITH_DEV_D1_DATABASE_ID` (twice) with the dev D1 id
- `REPLACE_WITH_PROD_KV_NAMESPACE_ID` and `REPLACE_WITH_PROD_D1_DATABASE_ID` in `env.prod`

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
| Root directory | `/` |

`--env=""` explicitly selects the top-level (dev) config. Do not use `--env prod` here.

**Settings > Build > Variables and secrets** (build-time; `NEXT_PUBLIC_*` values are inlined into
the bundle, so they must be set here, not only as runtime vars). All are **dev** values and public:

- `NEXT_PUBLIC_SUPABASE_URL` = the `techhub-dev` project URL
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = the `techhub-dev` publishable key
- `NEXT_PUBLIC_SITE_URL` = `https://techhub-dev.<subdomain>.workers.dev`
- `NEXT_TELEMETRY_DISABLED` = `1`

Never put a secret key or a prod value here.

**Settings > Domains & Routes > workers.dev**: enable Cloudflare Access so only the team can open
dev (ENV-6). Add the same URL to the dev Supabase redirect list (above).

### 4. Production Worker

Never deployed from the dashboard or a laptop. The `v*` tag pipeline runs `make deploy-prod`
(`opennextjs-cloudflare deploy --env prod`), which creates the `techhub` Worker on its first run
and attaches `techhub.exposition.lk` as a custom domain.

### 5. API token for CI

"Edit Cloudflare Workers" template, scoped to this account only, plus **Workers KV Storage: Edit**
and **D1: Edit** (the deploy writes the prebuilt pages to KV and creates the D1 table). Store it as
`CLOUDFLARE_API_TOKEN` in the `production` and `preview` GitHub environments.

### 6. Access and alerts

1. Cloudflare Access (Zero Trust, free to 50 users): applications covering the `techhub-dev`
   workers.dev hostname and the preview hostnames, allowing the team's emails; a service token
   for Playwright.
2. Notifications: Workers usage alert at 70% of daily requests (NFR-COST-4). Watch **KV writes**
   in the account's Workers KV metrics: the Free limit is 1,000 writes/day across dev and prod
   together.

### Backups (NFR-REL-1, open)

The SRS and threat model put nightly `pg_dump` backups in a private R2 bucket. Without R2 this
needs a no-card alternative (for example an encrypted dump stored as a GitHub Actions artifact or
committed to a private backup repository). Not decided yet; tracked in #13.

## GitHub (repo settings)

Environments (Settings > Environments):

| Environment | Secrets | Variables |
|---|---|---|
| `preview` | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | dev `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL` |
| `dev` | `SUPABASE_DB_URL` (dev), for migrations on `main`. The dev Worker itself is deployed by Workers Build. | none |
| `production` | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `SUPABASE_DB_URL` (prod) | prod values; **required reviewer: the lead**; deployment tags `v*` only |

Security: Dependabot alerts and security updates on; secret scanning and push protection on.

## Local developer setup

1. Docker, Node 22, pnpm 10, gitleaks.
2. `make install && make hooks`
3. `cp .env.example .env.local`; put the dev Google/LinkedIn client ids and secrets in
   `supabase/.env`.
4. `make db-start`, copy the printed API URL and publishable key into `.env.local`, `make dev`.
