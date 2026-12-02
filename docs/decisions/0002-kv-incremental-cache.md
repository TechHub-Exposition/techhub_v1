# 0002: KV incremental cache and separate dev/prod Workers

Status: accepted, pending lead sign-off of the SRS changes listed below.
Date: 2026-12-02
Supersedes: decision 5 of `0001-opennext-spike.md` (R2 incremental cache).

## Context

The first Workers Build deploy failed: `Failed to provision remote R2 bucket
techhub-prod-opennext-cache ... 403 code 10042 Please enable R2 through the Cloudflare Dashboard`.
Enabling R2 requires a payment card on the Cloudflare account, even on the free tier. The account
belongs to a student club and is handed over yearly; nobody should attach a personal card.

The same deploy also used production resource names, because `wrangler.jsonc` had one Worker
(`techhub`, production) and the Workers Build ran it without an environment.

## Decision

1. **Incremental cache: Workers KV** (`kv-incremental-cache`, binding `NEXT_INC_CACHE_KV`).
   Tag cache stays **D1**, revalidation queue stays the **Durable Object queue**. SQLite-backed
   Durable Objects, KV and D1 are all on Workers Free with no card.
2. **Two Workers in one `wrangler.jsonc`:** the top level is **dev** (`techhub-dev`), `env.prod`
   is **production** (`techhub`). A deploy without `--env` therefore lands on dev, never prod.
   Dev deploys from `main` via the git-connected Workers Build (`--env=""`); prod deploys only from
   the `v*` tag pipeline (`make deploy-prod`, `--env prod`). PR Worker Previews are versions of
   `techhub-dev` and share its KV (prefix `preview`) and D1, which keeps them off production
   resources and off production's Durable Object namespace (ENV-4; this also settles the open
   question in 0001 about previews sharing the DOQueueHandler namespace with prod).
3. **`/` revalidates hourly, not every 5 minutes**, matching the SRS's "feed and landing pages also
   revalidate every hour". Freshness after edits (NFR-SEO-3) comes from on-demand
   `revalidatePath` / `revalidateTag`.

## KV Free limits and what they mean here

| Limit (per account, per day) | Free | What uses it |
|---|---|---|
| Writes | **1,000** | every ISR regeneration (1 write per page per regeneration), every deploy (1 write per prerendered page, currently 4) |
| Reads | 100,000 | every ISR page request that reaches the Worker |
| Storage | 1 GB | cache entries (old build ids are not purged; clear the namespace if it grows) |

Writes are the constraint, and dev and prod **share** the 1,000. Rules:

- Keep `export const revalidate` at **3600 or more** on ISR pages. Each page with continuous
  traffic costs up to 24 writes/day per environment at 3600, 288 at 300.
- Prefer on-demand revalidation from Server Actions and admin RPC callers over short timers.
- Event pages (FR-EVT) should revalidate at the event end time or hourly, as the SRS says, and be
  prerendered sparingly: every prerendered page is one write per deploy.
- When writes run out, KV `put` fails, OpenNext logs `Failed to set to cache` and keeps serving the
  stale entry, re-rendering on later requests. Pages stay up but cost more CPU and Supabase reads.
  The Workers usage alert should include KV writes.

If this becomes binding, the options are: move to R2 (needs a card on an org-owned account), or
Workers Paid ($5/month, the one pre-agreed cost in SRS C-2), which raises KV writes to 1M/month.

## Swapping back to R2

`open-next.config.ts` has the two-step recipe in a comment: change the import to
`r2-incremental-cache`, and replace each `NEXT_INC_CACHE_KV` entry in `wrangler.jsonc` with an
`r2_buckets` entry for `NEXT_INC_CACHE_R2_BUCKET`. Nothing else in the app refers to the cache.

## Not changed: `middleware.ts` → `proxy.ts`

Next 16's deprecation notice for `middleware` stays accepted (0001, decision 2). `proxy.ts` is
Node-runtime only, and OpenNext 1.20.19 still documents Node middleware on workerd as
experimental (`bundle-node-middleware.js`). Revisit when OpenNext drops that note.

## The "no such Durable Object class is exported" warning

Printed while `opennextjs-cloudflare deploy` populates the cache. It comes from wrangler's local
platform proxy (`getPlatformProxy`), which loads the bindings without the Worker's code. The
deployed `.open-next/worker.js` does export `DOQueueHandler`. Harmless; no config change needed.

## SRS and threat model text to update (lead)

C-1, C-2, A-6, NFR-PERF-3, §5.2, ENV-4 and the threat model's cache rows say R2 for the cache.
NFR-REL-1, NFR-REL-3 and threat model row D (backups) say R2 for backups: that now needs a no-card
alternative, e.g. an encrypted `pg_dump` kept as a GitHub Actions artifact (90-day max retention)
or pushed to a private backup repository. Tracked in #13, not implemented here.
