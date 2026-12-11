import "server-only";
import { createPublicClient } from "@/lib/supabase/public";
import { introWordMap, type LandingCopyRow, type SitemapEventRecord } from "./sitemap-landing";

// PostgREST returns at most 100 rows per request (SEC-12) and one Worker request may make 50
// subrequests (A-5): 45 pages of events + 4 pages of landing copy = 49. 45 pages is ~4,500 events.
const PAGE_SIZE = 100;
const MAX_EVENT_PAGES = 45;
const MAX_COPY_PAGES = 4;

const EVENT_COLUMNS =
  "slug, type, subtype, city, topics, mode, starts_at, ends_at, updated_at, cancelled_at, cover_path, institution:institutions(slug)";

// Facets an admin writes an intro for (needsAdminCopy in landing.ts).
const COPY_FACETS = ["type", "subtype", "city", "topic", "institution"];

type EventRow = {
  slug: string;
  type: string;
  subtype: string | null;
  city: string | null;
  topics: string[] | null;
  mode: SitemapEventRecord["mode"];
  starts_at: string;
  ends_at: string;
  updated_at: string;
  cancelled_at: string | null;
  cover_path: string | null;
  institution: { slug: string } | null;
};

/**
 * FR-SEO-5: every approved, not removed event (past, upcoming and cancelled), read with the public
 * key. Cancelled events keep their URL (FR-EVT-6), so they stay in the event sitemaps. Throws on a
 * database error so ISR keeps serving the last good sitemap instead of an empty one.
 */
export async function listSitemapEvents(): Promise<SitemapEventRecord[]> {
  const db = createPublicClient();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const out: SitemapEventRecord[] = [];
  for (let page = 0; page < MAX_EVENT_PAGES; page++) {
    const from = page * PAGE_SIZE;
    const { data, error } = await db
      .from("events")
      .select(EVENT_COLUMNS)
      .eq("status", "approved")
      .is("removed_at", null)
      .order("slug")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`sitemap events: ${error.message}`);
    const batch = (data ?? []) as unknown as EventRow[];
    for (const r of batch) {
      out.push({
        slug: r.slug,
        type: r.type,
        subtype: r.subtype,
        city: r.city,
        topics: r.topics ?? [],
        mode: r.mode,
        institutionSlug: r.institution?.slug ?? null,
        startsAt: r.starts_at,
        endsAt: r.ends_at,
        updatedAt: r.updated_at,
        cancelled: r.cancelled_at !== null,
        imageUrl: r.cover_path && supabaseUrl ? `${supabaseUrl}/storage/v1/object/public/${r.cover_path}` : null,
      });
    }
    if (batch.length < PAGE_SIZE) return out;
  }
  console.error(`sitemap: stopped at ${MAX_EVENT_PAGES * PAGE_SIZE} events; the list needs a database-side fix`);
  return out;
}

/** Word count of every admin intro, keyed `${facet}:${key}`; decides which landing pages are indexable. */
export async function listLandingIntroWords(): Promise<Map<string, number>> {
  const db = createPublicClient();
  const rows: LandingCopyRow[] = [];
  for (let page = 0; page < MAX_COPY_PAGES; page++) {
    const from = page * PAGE_SIZE;
    const { data, error } = await db
      .from("landing_copy")
      .select("facet, key, intro_md")
      .in("facet", COPY_FACETS)
      .order("facet")
      .order("key")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`sitemap landing copy: ${error.message}`);
    const batch = (data ?? []) as unknown as LandingCopyRow[];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return introWordMap(rows);
}
