import "server-only";
import { createPublicClient } from "@/lib/supabase/public";
import type { EventSearch } from "./search-params";

const PAGE_SIZE = 20;

export async function searchPublicEvents(search: EventSearch) {
  const now = new Date();
  // The existing security-invoker RPC supports historical results through p_from.
  const { data, error } = await createPublicClient()
    .rpc("search_events", {
      p_q: search.q || null,
      p_host_page: search.host,
      p_from: search.past ? "-infinity" : now.toISOString(),
      p_after_starts_at: search.after,
      p_after_id: search.afterId,
      p_limit: PAGE_SIZE + 1,
    })
    .select("id, slug, title, starts_at, ends_at")
    .order("starts_at")
    .order("id");

  if (error) {
    console.error("searchPublicEvents failed:", error.code);
    return null;
  }

  const rows = (data ?? []) as { id: string; slug: string; title: string; starts_at: string; ends_at: string }[];
  const events = rows.slice(0, PAGE_SIZE);
  const last = events.at(-1);
  return {
    events: events.map((event) => ({ ...event, ended: Date.parse(event.ends_at) <= now.getTime() })),
    next: last && rows.length > PAGE_SIZE ? { after: last.starts_at, afterId: last.id } : null,
  };
}
