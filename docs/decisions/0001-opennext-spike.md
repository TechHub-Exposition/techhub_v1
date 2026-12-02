# 0001: OpenNext on Cloudflare Workers spike

Status: accepted for scaffold, **pending a real Cloudflare deploy** (OI-10, NFR-PERF-6).
Date: 2026-12-01

## Versions pinned

| Package | Version | Why |
|---|---|---|
| next | 16.4.6 | `@opennextjs/cloudflare` 1.20.19 peer range is `>=15.5.29 <16 \|\| >=16.4.5` |
| @opennextjs/cloudflare | 1.20.19 | latest |
| wrangler | 4.170.0 | OpenNext peer `^4.148.0` |
| @supabase/ssr | 0.12.7 | `getClaims()` support |

Versions are exact (`.npmrc save-exact`). Dependabot groups Next, React and OpenNext so they move together.

## Decisions

1. **Cache Components (`cacheComponents`, `"use cache"`) are off.** OpenNext 1.20 prints
   "Cache Components are not fully supported on Cloudflare yet". Public pages use classic ISR:
   `export const revalidate = N` plus `revalidatePath` / `revalidateTag`. Revisit when OpenNext
   drops the warning.
2. **Edge `middleware.ts`, not Next 16 `proxy.ts`.** `proxy` is Node-runtime only, and OpenNext marks
   Node middleware as experimental. Next prints a deprecation notice for `middleware`; accept it.
3. **Middleware runs only on session routes** (`/me`, `/submit`, `/admin`, `/auth`). Cached public
   pages pay no middleware CPU, and nothing that reads the session touches the ISR cache (SEC-14).
4. **OAuth redirect URLs come from `NEXT_PUBLIC_SITE_URL`, not request headers.** `wrangler dev`
   rewrote Host/Origin to the custom-domain route during the spike, which produced a redirect to
   the prod hostname from a local run.
5. **Cache stack:** R2 incremental cache, D1 tag cache, Durable Object queue (SRS C-1).
   Superseded by `0002-kv-incremental-cache.md`: KV replaces R2 (R2 needs a payment card).

## Results (local `wrangler dev`, workerd, 4 vCPU container)

| Check | Result |
|---|---|
| `opennextjs-cloudflare build` | passes |
| Worker size | 7.2 MiB raw, **1.54 MiB gzip** (Free limit 3 MiB). CI fails above 2.75 MiB. |
| `/` repeated anonymous requests | `x-nextjs-cache: HIT`, same render timestamp across requests, `Cache-Control: s-maxage=…, stale-while-revalidate` |
| `/me` logged out | 307 to `/login?next=/me`, `Cache-Control: private, no-store` |
| `/auth/callback?next=//evil.com` (no code) | 307 to `/login?error=1` |
| `/login` → Continue with Google | redirect to `<supabase>/auth/v1/authorize?provider=google&code_challenge=…&code_challenge_method=s256`, PKCE verifier cookie set (SameSite=Lax) |
| Security headers on `/` | CSP (Report-Only), X-Frame-Options, nosniff, Referrer-Policy, HSTS present |
| CPU, cache hit on `/` | ~5 ms per request (workerd process CPU minus static-asset baseline) |
| CPU, `/login` (dynamic SSR) | ~5.7 ms |
| CPU, `/me` (middleware + redirect) | ~8.8 ms |

The CPU numbers are **local upper bounds, not Cloudflare's metric**: they include miniflare's local
R2/D1 emulation and dev-server overhead, measured from `/proc` over 400 sequential requests.
They say the design is in range, not that it fits. `/me` is closest to the limit and is the one to
watch.

## Not verified (needs accounts)

- **Google code exchange end to end.** Needs a dev Google OAuth client and a Supabase Auth server.
  The local Supabase Docker images could not be pulled in the spike environment.
- **Real CPU time** from Cloudflare Workers metrics on a deployed preview (NFR-PERF-6 acceptance).
- Worker Previews with a separate Durable Object namespace: previews are versions of the same
  Worker, so the `DOQueueHandler` class may be shared with production, which ENV-4 forbids. If so,
  use the ENV-5 fallback (separate `techhub-preview` Worker).
- Whether `preview_urls: false` on the production Worker also disables Worker Previews.
- Login on PR previews: the OAuth return URL comes from `NEXT_PUBLIC_SITE_URL`, which is inlined at
  build time, so the preview workflow must know the preview hostname before building. If Worker
  Preview URLs are not predictable from the PR name, log in on the long-lived `main` preview instead.
- On-demand revalidation through the DO queue and D1 tag cache on a real account.

## To finish the spike

1. Create the accounts and resources in `docs/setup-accounts.md`.
2. Open a PR: the Preview workflow deploys it. Log in with Google on the preview, land on `/me`.
3. Run ~500 requests against `/` and `/me` on the preview; read CPU p99 in Workers metrics.
   Record the numbers here. If cache-hit p99 > 10 ms, move to Workers Paid ($5/month) per NFR-PERF-6.
