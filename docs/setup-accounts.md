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
   - dev: `http://localhost:3000/**`, `http://localhost:8787/**`, and your own preview pattern
     `https://*-techhub.<your-subdomain>.workers.dev/**`. Never a bare `*.workers.dev`.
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

1. Add `exposition.lk` zone if not already there (DNSSEC on). Workers Free plan.
2. Create: R2 buckets `techhub-prod-opennext-cache`, `techhub-preview-opennext-cache`;
   D1 databases `techhub-prod-tag-cache`, `techhub-preview-tag-cache`. Put the D1 ids into
   `wrangler.jsonc`.
3. API token for CI: "Edit Cloudflare Workers" scoped to this account only, plus R2 and D1 edit if
   the deploy creates cache entries.
4. Cloudflare Access (Zero Trust, free to 50 users): an application covering the preview hostnames,
   allowing the team's emails; a service token for Playwright.
5. Notifications: Workers usage alert at 70% of daily requests (NFR-COST-4).

## GitHub (repo settings)

Environments (Settings > Environments):

| Environment | Secrets | Variables |
|---|---|---|
| `preview` | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | dev `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL` |
| `dev` | same as preview + `SUPABASE_DB_URL` (dev) | dev values |
| `production` | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `SUPABASE_DB_URL` (prod) | prod values; **required reviewer: the lead**; deployment tags `v*` only |

Security: Dependabot alerts and security updates on; secret scanning and push protection on.

## Local developer setup

1. Docker, Node 22, pnpm 10, gitleaks.
2. `make install && make hooks`
3. `cp .env.example .env.local`; put the dev Google/LinkedIn client ids and secrets in
   `supabase/.env`.
4. `make db-start`, copy the printed API URL and publishable key into `.env.local`, `make dev`.
