/**
 * Sitemaps (FR-SEO-5): the pure rules. XML building, escaping and chunking. No I/O here, so every
 * rule is unit-tested; the database side comes later.
 */
import { PROD_ORIGIN } from "@/lib/robots-headers";
import { eventPath } from "./paths";

/** Google allows 50,000 URLs per sitemap; the SRS paginates at 45,000 (FR-SEO-5). */
export const MAX_URLS_PER_SITEMAP = 45_000;

export type SitemapEntry = {
  /** Site-relative path, e.g. "/e/ai-night-2026-12-10". */
  path: string;
  /** Last meaningful content change (ISO timestamp). Never the render time. */
  lastModified?: string | null;
  /** Absolute URL of the cover image, listed as `<image:image>` (FR-SEO-19). */
  imageUrl?: string | null;
};

const NS = "http://www.sitemaps.org/schemas/sitemap/0.9";
const IMAGE_NS = "http://www.google.com/schemas/sitemap-image/1.1";

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** `<lastmod>` in UTC, or nothing when the date is missing or invalid. */
function lastmodTag(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : `<lastmod>${date.toISOString()}</lastmod>`;
}

/** `<image:image>` for an https cover URL; anything else is left out. */
function imageTag(url?: string | null): string {
  return url && /^https:\/\//.test(url) ? `<image:image><image:loc>${escapeXml(url)}</image:loc></image:image>` : "";
}

function locTag(path: string): string {
  return `<loc>${escapeXml(PROD_ORIGIN + path)}</loc>`;
}

/** A child sitemap: one `<url>` per page. */
export function buildUrlset(entries: SitemapEntry[]): string {
  const urls = entries
    .map((e) => `<url>${locTag(e.path)}${lastmodTag(e.lastModified)}${imageTag(e.imageUrl)}</url>`)
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="${NS}" xmlns:image="${IMAGE_NS}">${urls}</urlset>`;
}

/** The index at /sitemap.xml: one `<sitemap>` per child sitemap. */
export function buildSitemapIndex(children: SitemapEntry[]): string {
  const items = children
    .map((c) => `<sitemap>${locTag(c.path)}${lastmodTag(c.lastModified)}</sitemap>`)
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="${NS}">${items}</sitemapindex>`;
}

/** Newest valid `lastModified` among the entries, used as the index's own lastmod. */
export function latestLastModified(entries: SitemapEntry[]): string | null {
  let latest = Number.NEGATIVE_INFINITY;
  for (const e of entries) {
    const t = e.lastModified ? new Date(e.lastModified).getTime() : Number.NaN;
    if (!Number.isNaN(t) && t > latest) latest = t;
  }
  return Number.isFinite(latest) ? new Date(latest).toISOString() : null;
}

/** Splits a long list into pages of at most `size`. An empty list gives no pages. */
export function chunkEntries<T>(items: T[], size = MAX_URLS_PER_SITEMAP): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

// ---- Event sitemaps --------------------------------------------------------------------------

/** What the sitemap needs from one public event row. */
export type EventSitemapRow = { slug: string; type: string; updatedAt: string; imageUrl?: string | null };

export type SitemapFile = { name: string; entries: SitemapEntry[] };

/** File name of a child sitemap: `events-meetups.xml`, then `events-meetups-2.xml`, ... */
export function eventSitemapName(type: string, page: number): string {
  return page <= 1 ? `events-${type}.xml` : `events-${type}-${page}.xml`;
}

/**
 * One sitemap file per event type (upcoming and past together), split every 45,000 URLs
 * (FR-SEO-5). Sorted so the output is stable between runs.
 */
export function eventSitemapFiles(rows: EventSitemapRow[]): SitemapFile[] {
  const byType = new Map<string, SitemapEntry[]>();
  for (const row of rows) {
    const list = byType.get(row.type) ?? [];
    list.push({ path: eventPath(row.slug), lastModified: row.updatedAt, imageUrl: row.imageUrl });
    byType.set(row.type, list);
  }
  return [...byType.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([type, entries]) => {
      entries.sort((a, b) => a.path.localeCompare(b.path));
      return chunkEntries(entries).map((chunk, i) => ({
        name: eventSitemapName(type, i + 1),
        entries: chunk,
      }));
    });
}

/** The index's own entries: one per child file, dated by its newest page. */
export function sitemapIndexEntries(files: SitemapFile[]): SitemapEntry[] {
  return files.map((f) => ({
    path: `/sitemaps/${f.name}`,
    lastModified: latestLastModified(f.entries),
  }));
}
