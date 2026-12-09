import {
  broaderFilters,
  duplicatesParent,
  isIndexable,
  isValidMonth,
  landingCopyKey,
  landingKind,
  landingPath,
  monthOf,
  wordCount,
  type LandingFilter,
  type ListCounts,
} from "./landing";
import { chunkEntries, type EventSitemapRow, type SitemapEntry, type SitemapFile } from "./sitemap";

const DAY_MS = 86_400_000;

/** One approved, not cancelled, not removed event, with only the fields landing pages are built from. */
export type LandingSitemapEvent = {
  type: string;
  subtype: string | null;
  city: string | null;
  topics: string[];
  mode: "in_person" | "online" | "hybrid";
  institutionSlug: string | null;
  startsAt: string;
  endsAt: string;
  updatedAt: string;
};

/**
 * Every landing filter whose list the event appears in. Mirrors landingPathsForEvent (landing.ts);
 * a test keeps the two in step.
 */
export function filtersForEvent(e: LandingSitemapEvent, now: Date = new Date()): LandingFilter[] {
  const filters: LandingFilter[] = [{ type: e.type }];
  if (e.subtype) filters.push({ type: e.type, subtype: e.subtype });
  if (e.city) filters.push({ city: e.city }, { type: e.type, city: e.city });
  for (const topic of e.topics) filters.push({ topic });
  if (e.institutionSlug) filters.push({ institution: e.institutionSlug });
  if (e.mode !== "in_person") filters.push({ online: true });
  const month = monthOf(e.startsAt);
  if (isValidMonth(month, now)) {
    filters.push({ month });
    if (e.city) filters.push({ type: e.type, city: e.city, month });
  }
  return filters;
}

type Tally = { filter: LandingFilter; counts: ListCounts; lastModified: string };

/**
 * FR-SEO-5, FR-SEO-9: the landing pages that belong in a sitemap. A page is listed only when it
 * would render `index` (enough events, enough admin copy) AND it is its own canonical, so no
 * thin page and no duplicate of a broader page is ever submitted. Counts use the same windows as
 * the pages: upcoming = ends in the future, past = ended within the last 365 days.
 *
 * `introWords` maps `${facet}:${key}` (see landingCopyKey) to the word count of the admin intro.
 * lastmod is the newest `updated_at` among the events the page lists.
 */
export function landingSitemapEntries(
  events: LandingSitemapEvent[],
  introWords: ReadonlyMap<string, number>,
  now: Date = new Date(),
): SitemapEntry[] {
  const nowMs = now.getTime();
  const tallies = new Map<string, Tally>();

  for (const e of events) {
    const endsMs = new Date(e.endsAt).getTime();
    const upcoming = endsMs >= nowMs;
    const recentPast = !upcoming && endsMs >= nowMs - 365 * DAY_MS;
    if (!upcoming && !recentPast) continue;

    const updatedMs = new Date(e.updatedAt).getTime();
    const seen = new Set<string>(); // an event counts once per page, even with a repeated topic
    for (const filter of filtersForEvent(e, now)) {
      const path = landingPath(filter);
      if (seen.has(path)) continue;
      seen.add(path);
      const tally = tallies.get(path) ?? { filter, counts: { upcoming: 0, past12m: 0 }, lastModified: e.updatedAt };
      if (upcoming) tally.counts.upcoming += 1;
      else tally.counts.past12m += 1;
      if (updatedMs > new Date(tally.lastModified).getTime()) tally.lastModified = e.updatedAt;
      tallies.set(path, tally);
    }
  }

  const wordsFor = (f: LandingFilter): number => {
    const key = landingCopyKey(f);
    return key ? (introWords.get(`${key.facet}:${key.key}`) ?? 0) : 0;
  };

  const entries: SitemapEntry[] = [];
  for (const [path, tally] of tallies) {
    const kind = landingKind(tally.filter);
    if (kind === null) continue;
    if (!isIndexable({ kind, ...tally.counts, introWords: wordsFor(tally.filter) })) continue;
    // Same rule as canonicalFilter: an identical list to a broader page means that page is canonical.
    const duplicate = broaderFilters(tally.filter).some((parent) => {
      const parentCounts = tallies.get(landingPath(parent))?.counts;
      return parentCounts !== undefined && duplicatesParent(tally.counts, parentCounts);
    });
    if (duplicate) continue;
    entries.push({ path, lastModified: tally.lastModified });
  }
  return entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/** `landing.xml`, then `landing-2.xml`, ... once a file passes the 45,000-URL cap (FR-SEO-5). */
export function landingSitemapFiles(entries: SitemapEntry[]): SitemapFile[] {
  return chunkEntries(entries).map((chunk, i) => ({
    name: i === 0 ? "landing.xml" : `landing-${i + 1}.xml`,
    entries: chunk,
  }));
}

/** What the one paged events query returns: enough for the event sitemaps and the landing pages. */
export type SitemapEventRecord = EventSitemapRow & {
  subtype: string | null;
  city: string | null;
  topics: string[];
  mode: "in_person" | "online" | "hybrid";
  institutionSlug: string | null;
  startsAt: string;
  endsAt: string;
  cancelled: boolean;
};

/** Landing page lists exclude cancelled events; event sitemaps keep them (their URLs stay live). */
export function landingEventsOf(records: SitemapEventRecord[]): LandingSitemapEvent[] {
  return records
    .filter((r) => !r.cancelled)
    .map((r) => ({
      type: r.type,
      subtype: r.subtype,
      city: r.city,
      topics: r.topics,
      mode: r.mode,
      institutionSlug: r.institutionSlug,
      startsAt: r.startsAt,
      endsAt: r.endsAt,
      updatedAt: r.updatedAt,
    }));
}

export type LandingCopyRow = { facet: string; key: string; intro_md: string | null };

/** `${facet}:${key}` to the word count of the admin intro; a missing intro counts as 0 words. */
export function introWordMap(rows: LandingCopyRow[]): Map<string, number> {
  return new Map(rows.map((r) => [`${r.facet}:${r.key}`, wordCount(r.intro_md?.trim())]));
}
