# Sitemaps, Search Console and visibility tracking

Owner: Discovery/SEO (issue #23). Covers FR-SEO-5, FR-SEO-15, NFR-SEO-7, NFR-SEO-8.

## What the app serves (FR-SEO-5)

`/sitemap.xml` is a sitemap index. It is rewritten (`next.config.ts`) to `src/app/sitemaps/[name]/route.ts`,
which serves every file below. The route is ISR (`revalidate = 3600`) and is refreshed on demand by
`revalidatePublishedEvent()` after every publish, edit, cancel and unpublish (NFR-SEO-3).

| File | Contents | lastmod |
|---|---|---|
| `/sitemaps/events-{type}.xml` (`-2`, `-3`, ... past 45,000 URLs) | Every approved, not removed event of that type: upcoming, past and cancelled | the event's `updated_at` |
| `/sitemaps/landing.xml` | Landing pages that would render `index`: at least 3 upcoming or 5 past-12-month events, and 80+ words of admin intro for type, subtype, city, topic and institution pages. Pages that duplicate a broader page are left out. Institution pages (`/i/`) are landing pages | newest `updated_at` of the events the page lists |
| `/sitemaps/pages.xml` | Approved `/p/` pages | the page's `updated_at` |

Rules live in `src/modules/events/sitemap-landing.ts` and mirror `landing.ts` and `landing-queries.ts`.
If the page rules change, change both. `e2e/sitemap.spec.ts` checks that a listed landing page is not noindex
and is canonical to itself.

Known limits:

- One request may make 50 subrequests on Workers Free (A-5) and PostgREST returns 100 rows per request
  (SEC-12), so the event sitemaps cover about 4,500 events and `pages.xml` about 4,500 pages. The code logs
  `sitemap: stopped at ...` when it hits the cap. The fix is a database function that returns the list in one
  request (migration, RLS and pgTAP: needs the lead's sign-off).
- A new approved page, or an admin saving landing intro copy, shows up within an hour (ISR), not within 60 s.
- Image entries (FR-SEO-19, priority S) are not in the sitemaps yet.
- Articles (T3) are not in the sitemaps yet.

## Check a sitemap

```
curl.exe -s https://techhub.exposition.lk/sitemap.xml
curl.exe -s https://techhub.exposition.lk/sitemaps/landing.xml
curl.exe -I https://techhub.exposition.lk/sitemaps/pages.xml
```

URLs inside the files always use the production origin, on every environment. The dev Worker
(`techhub-dev.techhub-exposition.workers.dev`) serves the same files with `X-Robots-Tag: noindex`.

### Verify revalidation on the dev Worker (do this once, before launch)

Unit tests mock `revalidatePath`, so only a deployed Worker proves it works for the route handler.

1. Open `/sitemaps/events-{type}.xml` and note the `lastmod` of one event.
2. As admin, edit that event (a text fix) or approve a pending one of the same type.
3. Within 60 s reload the file (add `?x=1` to dodge the browser cache). The `lastmod` must change, or the new
   event must be listed.
4. If it does not, the pattern `revalidatePath("/sitemaps/[name]", "page")` does not reach the route handler.
   Fall back to passing the event's `type` into `revalidatePublishedEvent()` and revalidating the exact paths
   (`/sitemaps/events-{type}.xml` and `/sitemaps/index.xml`), and tell the lead.

## One-time setup before launch (FR-SEO-15)

Needs the production domain live with `/privacy` and `/terms` (docs/setup-accounts.md), and a person with
Cloudflare DNS access.

**Google Search Console**

1. Add a property. Preferred: **Domain** `exposition.lk`, verified with a DNS TXT record in the Cloudflare zone.
   Without DNS access: **URL prefix** `https://techhub.exposition.lk/`, verified with the HTML tag or file method.
2. Sitemaps, then add `https://techhub.exposition.lk/sitemap.xml`. Submit the index only: Google finds the child files.
3. Wait for status **Success**, and check the discovered URL count against the sitemap files.

**Bing Webmaster Tools**

1. Sign in and import the site from Search Console, or add `https://techhub.exposition.lk/` and verify it.
2. Sitemaps, then submit the same `sitemap.xml`.

Acceptance: on launch day both consoles show the sitemap as processed. Put a screenshot in the launch checklist.

| Item | Who |
|---|---|
| Cloudflare DNS access (TXT record) | [name, set by lead] |
| Search Console and Bing owner, and the weekly reviewer | [name, set by lead] |

## Weekly review (FR-SEO-15, NFR-SEO-6, NFR-SEO-7)

Named owner, every week, in Search Console. Log one line per week below.

1. **Pages**: indexed vs not indexed, and the reasons. Act on:
   - "Submitted URL marked noindex" or "Alternate page with proper canonical tag" for a sitemap URL: the sitemap
     rules disagree with the page rules. This is a bug in `sitemap-landing.ts`.
   - "Not found (404)" on a `/e/` URL that was ever public: must be 0 (NFR-SEO-4).
   - "Crawled, currently not indexed" on events: note it, see below.
2. **Indexing coverage (NFR-SEO-7, target 90%)**: Pages report, filter by one sitemap (`events-{type}.xml`),
   count event URLs published at least 28 days ago. Indexed / submitted should be at least 90%. A miss starts an
   investigation (thin descriptions, duplicates of the organiser's page: FR-SEO-20), not a release block.
3. **Event enhancements** (NFR-SEO-1): 0 invalid items.
4. **Core Web Vitals** (NFR-SEO-6): at least 75% of mobile URLs Good once field data exists.
5. **Sitemaps**: last read date is recent; discovered URLs match what the files list.

| Week of | Owner | Indexed % (28 days+) | Invalid events | CWV Good % | Notes / actions |
|---|---|---|---|---|---|

## Monthly visibility report (NFR-SEO-8)

Once a month, copy this template to `docs/reports/visibility-YYYY-MM.md` and fill it from Search Console,
Performance, last 28 days. Tracked, not an acceptance gate.

**1. Aggregation queries** (Performance, Queries, filter "Queries containing"):

| Query | Impressions | Avg position | Clicks |
|---|---|---|---|
| tech events Sri Lanka | | | |
| hackathons Sri Lanka | | | |
| CTF Sri Lanka | | | |
| tech events Colombo | | | |

**2. Event rich results**: Performance, Search appearance, **Events**: impressions and clicks.

**3. Clicks per landing page type** (Performance, Pages, filter "URL contains" or custom regex):

| Page type | Filter | Impressions | Clicks |
|---|---|---|---|
| Event pages | contains `/e/` | | |
| Pages (clubs, companies) | contains `/p/` | | |
| Institution | contains `/i/` | | |
| Topic | contains `/events/topic/` | | |
| City | contains `/events/in/` | | |
| Online | contains `/events/online` | | |
| Month | regex `/events/[0-9]{4}-[0-9]{2}$` | | |
| Type, subtype, type + city (+ month) | other `/events/` URLs | | |

**4. Notes**: what moved since last month, and what to do about it (copy to write, pages to merge, events to fix).