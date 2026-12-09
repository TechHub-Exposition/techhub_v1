import "server-only";
import { createPublicClient } from "@/lib/supabase/public";

// PostgREST returns at most 100 rows per request (SEC-12) and one Worker request may make 50
// subrequests (A-5), so this reads up to 45 pages, about 4,500 approved pages.
const PAGE_SIZE = 100;
const MAX_PAGES = 45;

export type PageSitemapRow = { handle: string; updatedAt: string };

/**
 * FR-SEO-5: approved pages (clubs, companies, communities), read with the public key. Throws on a
 * database error so ISR keeps serving the last good sitemap instead of an empty one.
 */
export async function listPageSitemapRows(): Promise<PageSitemapRow[]> {
  const db = createPublicClient();
  const out: PageSitemapRow[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE;
    const { data, error } = await db
      .from("pages")
      .select("handle, updated_at")
      .eq("status", "approved")
      .order("handle")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`sitemap pages: ${error.message}`);
    const batch = (data ?? []) as unknown as { handle: string; updated_at: string }[];
    for (const r of batch) out.push({ handle: r.handle, updatedAt: r.updated_at });
    if (batch.length < PAGE_SIZE) return out;
  }
  console.error(`sitemap: stopped at ${MAX_PAGES * PAGE_SIZE} pages; the list needs a database-side fix`);
  return out;
}
