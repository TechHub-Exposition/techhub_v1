import type { SitemapEntry } from "./sitemap";

/** FR-SEO-5: approved pages live in one file, listed in the index without a lastmod. */
export const PAGES_SITEMAP_NAME = "pages.xml";

export type PageSitemapInput = { handle: string; updatedAt: string };

/** `/p/<handle>` with the page's own `updated_at` as lastmod. Handles are `[a-z0-9_]`, so safe in a URL. */
export function pageSitemapEntries(rows: PageSitemapInput[]): SitemapEntry[] {
  return rows.map((r) => ({ path: `/p/${r.handle}`, lastModified: r.updatedAt }));
}
