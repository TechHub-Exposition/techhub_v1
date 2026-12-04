/**
 * Only production may be indexed. Every other build (techhub-dev on workers.dev, Worker Previews,
 * local) sends `X-Robots-Tag: noindex`, because dev carries seed data: fake fixtures, an XSS test
 * event and real organisers' past events (seed-data/dev). Indexed copies would compete with prod
 * pages for the same events (FR-SEO-20) and show stale or fake listings in search.
 *
 * Fail closed: a build whose NEXT_PUBLIC_SITE_URL isn't exactly the prod origin is noindex.
 */
export const PROD_ORIGIN = "https://techhub.exposition.lk";

export function robotsHeaders(siteUrl: string | undefined): { key: string; value: string }[] {
  let origin: string | null = null;
  try {
    origin = siteUrl ? new URL(siteUrl).origin : null;
  } catch {
    origin = null;
  }
  return origin === PROD_ORIGIN ? [] : [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];
}
