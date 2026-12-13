# 0003: Workers Free 10 ms CPU limit (#151)

Status: accepted 2026-12-13: stay on Workers Free (lead's call), mitigate in code, accept a low
1102 rate on cold or uncached requests. Workers Paid ($5/month) is the fix if that changes.
Date: 2026-12-13

## Problem

The dev Worker and PR previews return 1102 "Worker exceeded resource limits" (shown as 500/503
with none of the app's headers). The usage alert counted 79 in 200 minutes on 2026-12-13 out of
~4,000 requests. Preview Playwright runs fail a different set of pages on each run.

## Measurements

Local `wrangler dev` (workerd) against local Supabase with the seed data, 4-vCPU container.
CPU is workerd's CPU per request from `/proc/<pid>/task/*/schedstat`, not baseline-subtracted: a static
asset costs ~4-5 ms of that through wrangler's dev proxy, so treat the numbers as upper bounds.
Cloudflare's CPUs differ; the ratios matter more than the absolute values.

| Request | Before | After this change |
|---|---|---|
| First request on a new isolate (any route) | 150-340 ms | 150-320 ms |
| First hit of a route on a warm isolate | 30-130 ms | about the same |
| Cache HIT (`/`, `/guidelines`, `/e/[slug]`) | 11-17 ms | 11-17 ms |
| `/login` | 21-30 ms (SSR every time) | 11-13 ms (prerendered, cache HIT) |
| `/search` (no query, 20 results) | 50-70 ms | 22-26 ms (rewritten to ISR `/search/browse`) |
| HTML of a typical page | 49 KB | 30 KB |

A V8 profile of a cache HIT shows ~3-5 ms of JavaScript. A profile of `/login` showed react-markdown
at ~25% of its render: the root layout parsed the privacy, terms and guidelines markdown on every
SSR and ISR render for the footer dialogs. Those now load in the browser on first open.

## Why the errors are random

Cloudflare lets an isolate run over the limit "infrequently". Every new isolate pays module loading
(OpenNext evaluates the 7 MiB server bundle inside the first request) and every first hit of a route
pays that route's module loading and V8 compilation. A fresh preview version starts with only cold
isolates, and Playwright walks many distinct routes quickly, so isolates run out of slack and are
killed. Which requests land on a cold isolate is random.

## What fits in 10 ms and what doesn't

- Fits: cache HITs of ISR/static pages, static assets, middleware redirects.
- Doesn't fit, whatever we optimise: cold isolates, first hit of each route, SSR of dynamic routes
  (`/search`, `/feed`, `/pages`, `/me/*`, `/admin/*`, `/auth/callback`), ISR regeneration
  (`/e/[slug]` ~70-80 ms on a miss), sitemaps on a miss.

## Mitigations in place

- Footer legal dialogs load their markdown in the browser.
- `/login` is prerendered; `/search` without a query is served from the ISR route `/search/browse`
  (middleware rewrite, refreshed on publish with `/`). Queries stay dynamic.
- Preview CI runs `make warm-preview` before Playwright, so most routes are loaded once before the
  tests hit them. Best effort: it never fails the job.

## Options

1. **Workers Paid ($5/month)**: CPU limit 30 s by default. Ends the problem; needs a payment card.
   Also unlocks R2 and Cloudflare Access.
2. **Stay on Free** (chosen): keep public pages cached, keep dynamic pages small, accept a low error rate on
   cold or uncached requests. The usage alert keeps reporting them.
3. **Another free host** (for example Vercel Hobby, which is non-commercial use only): a migration of
   the deploy, cache and preview setup.

Not done, measured as small: importing the server handler at top level in a custom Worker entry
(moves ~20 ms of the first request into startup).
