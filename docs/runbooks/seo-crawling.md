# SEO: crawling, canonical URLs and IndexNow

Owner: Discovery/SEO (issue #19). Covers FR-SEO-6, -7, -14, -16, -18.

## What the app does by itself

- **robots.txt** (`src/app/robots.ts`): allows public routes; disallows `/admin`, `/me`, `/submit`,
  `/api`, `/search`; names `https://techhub.exposition.lk/sitemap.xml`. Identical on every
  environment. Non-production builds stay out of the index with `X-Robots-Tag: noindex`
  (`src/lib/robots-headers.ts`), which crawlers can only read if robots.txt lets them in.
- **Canonical URLs** (`src/lib/canonical.ts`, applied in `src/middleware.ts`): for `/e`, `/p`,
  `/events` and `/i`, uppercase, duplicate slashes and tracking parameters
  (`utm_*`, `fbclid`, `gclid`, ...) get a **301** to the canonical path. Trailing slashes get a
  **301** on every page, not just those four prefixes. `skipTrailingSlashRedirect`
  is on in `next.config.ts` so Next's own 308 doesn't pre-empt it. Page `<link rel="canonical">`
  is absolute on the production origin.
- **Removed events**: `410` for abuse removals (middleware), `404` for pending re-review.
- **Language**: English only, `<html lang="en">`, no `hreflang` until `/si/` and `/ta/` exist.

## IndexNow (FR-SEO-14, NFR-SEO-3)

`revalidatePublishedEvent()` pings IndexNow with the event URL, host page URL and `/` after every
publish, edit, cancel and unpublish. It logs `[indexnow] submitted N url(s) ...` and does nothing
unless `NEXT_PUBLIC_SITE_URL` is the production origin **and** `INDEXNOW_KEY` is set.

To turn it on in production (lead / Oshan, because it touches Worker config):

1. Generate a key: 32 hex characters, e.g. `openssl rand -hex 16`.
2. Add `"INDEXNOW_KEY": "<key>"` to `env.prod.vars` in `wrangler.jsonc` by PR (it is public by
   design; it is served at `https://techhub.exposition.lk/<key>.txt`, which `next.config.ts`
   rewrites to `src/app/indexnow/[key]/route.ts`). Not in the Cloudflare dashboard: each
   `wrangler deploy` replaces the Worker's plain-text variables with the config's, so a
   dashboard-only variable is lost on the next release. Production launch guide step A4.
3. Check `curl https://techhub.exposition.lk/<key>.txt` returns the key, then publish a test event
   and look for the `[indexnow]` log line.

Google does not use IndexNow and its Indexing API is not allowed for events. For Google, keep
sitemap `lastmod` accurate (issue #23) and use Search Console.

## Search bots must never be blocked (FR-SEO-18): Cloudflare settings

Not code, set in the Cloudflare dashboard on the production zone:

- **Bot Fight Mode** / Super Bot Fight Mode: leave **verified bots** on "Allow".
- **WAF custom rules and the rate-limiting rule**: add `and not cf.client.bot` (verified bots) to
  the expression, so Googlebot, Bingbot and social preview bots are never challenged.
- Do not put Cloudflare Access in front of production (previews only).

Acceptance: Google Search Console URL Inspection "Test live URL" on an event page fetches it
without a challenge.

## Page handle changes (FR-SEO-7)

When an approved page's handle changes (or two pages merge), the database writes
`/p/<old> -> /p/<new>` into `public.slug_redirects`. `src/middleware.ts` looks the old path up
(`src/lib/slug-redirect.ts`, cached 5 minutes at the edge) and answers **301**. The target is
re-validated as a same-site path, and a failed lookup never blocks the page.

## Titles, Open Graph images and image sitemaps (FR-SEO-2, -3, -19)

- **Titles** (`src/lib/seo-meta.ts`): events use `{Title} · {Sat 6 Dec 2026} · {City or Online} | Techhub`;
  landing pages use `{Subject} in {City} · {Month Year} | Techhub`. Descriptions are cut at a word
  boundary to 155 characters (the admin intro for landing pages, the summary for events).
- **OG images** (SRS v0.8.6): `og:image` is the event cover when it has one, otherwise the static
  1200x630 image for its type in `public/og/<type>.png` (`ogImageForType`). Landing pages use the
  type image, everything else `public/og/default.png`. Nothing is rendered at request time: `next/og`
  put the Worker over the Workers Free 3 MiB limit (PR 142). To add a type: add its slug to
  `OG_TYPES` in `src/modules/events/paths.ts` and a PNG with the same name (the unit test checks
  that each file exists). Static assets are cached by Cloudflare without a Cache Rule.
- **Image sitemap**: event sitemaps list each cover as `<image:image>`.
- **Check on the PR preview:** Facebook Sharing Debugger and LinkedIn Post Inspector for one event URL.
