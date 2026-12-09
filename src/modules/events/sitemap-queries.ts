import "server-only";
import { createPublicClient } from "@/lib/supabase/public";
import type { EventSitemapRow } from "./sitemap";

/** PostgREST returns at most 100 rows per request (SEC-12), so read in pages of that size. */
const PAGE_SIZE = 100;
/** Workers Free allows 50 subrequests per request (A-5): stay under it (about 4,500 events). */
const MAX_PAGES = 45;

type Row = { slug: string; type: string; updated_at: string };

/**
 * Every public event for the sitemaps (FR-SEO-5): approved and not removed, past and cancelled
 * ones included because their URLs stay live (FR-SEO-10, FR-EVT-6). RLS applies as for any
 * anonymous request, so pending and rejected events never appear.
 */
export async function listEventSitemapRows(): Promise<EventSitemapRow[]> {
  const db = createPublicClient();
  const rows: EventSitemapRow[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE;
    const { data, error } = await db
      .from("events")
      .select("slug, type, updated_at")
      .eq("status", "approved")
      .is("removed_at", null)
      .order("slug")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as unknown as Row[];
    for (const r of batch) rows.push({ slug: r.slug, type: r.type, updatedAt: r.updated_at });
    if (batch.length < PAGE_SIZE) return rows;
  }
  console.error("listEventSitemapRows: hit MAX_PAGES, the event sitemaps are truncated");
  return rows;
}