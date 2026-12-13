import "server-only";
import { createPublicClient } from "@/lib/supabase/public";
import { createUserClient } from "@/lib/supabase/server";
import type { MyPage } from "./queries";

export type SeriesStat = { label: string; value: string };

export type SeriesEdition = {
  id: string;
  year: number;
  title: string;
  heldOn: string | null;
  coverPath: string | null;
  story: string | null;
  stats: SeriesStat[];
  highlight: string | null;
  photoAlbumUrl: string | null;
  recapUrl: string | null;
  eventId: string | null;
  /** Slug of the linked event when the reader can see it (approved, or the owner's own). */
  eventSlug: string | null;
};

export type ManagedSeriesEdition = SeriesEdition & { status: "pending" | "approved" | "rejected" };

type EditionRow = {
  id: string;
  year: number;
  title: string;
  held_on: string | null;
  cover_path: string | null;
  story: string | null;
  stats: unknown;
  highlight: string | null;
  photo_album_url: string | null;
  recap_url: string | null;
  event_id: string | null;
  status: "pending" | "approved" | "rejected";
  event: { slug: string } | null;
};

// created_by and reviewed_at have no API grant (DR-29), so never select them.
const EDITION_SELECT =
  "id, year, title, held_on, cover_path, story, stats, highlight, photo_album_url, recap_url, event_id, status, event:events(slug)";

function toStats(raw: unknown): SeriesStat[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s): s is SeriesStat =>
      typeof s === "object" && s !== null && typeof (s as SeriesStat).label === "string" && typeof (s as SeriesStat).value === "string")
    .slice(0, 4);
}

function toEdition(row: EditionRow): ManagedSeriesEdition {
  return {
    id: row.id,
    year: row.year,
    title: row.title,
    heldOn: row.held_on,
    coverPath: row.cover_path,
    story: row.story,
    stats: toStats(row.stats),
    highlight: row.highlight,
    photoAlbumUrl: row.photo_album_url,
    recapUrl: row.recap_url,
    eventId: row.event_id,
    eventSlug: row.event?.slug ?? null,
    status: row.status,
  };
}

/**
 * FR-SER-1 / FR-SER-3: approved past-edition stories of a series page, newest first. Cookie-less
 * client, so /p/[handle] stays ISR-cacheable (rule 7); RLS also limits anon to approved rows.
 */
export async function listSeriesEditions(pageId: string): Promise<SeriesEdition[]> {
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("series_editions")
    .select(EDITION_SELECT)
    .eq("page_id", pageId)
    .eq("status", "approved")
    .order("year", { ascending: false })
    .limit(30);
  if (error) {
    console.error("listSeriesEditions failed:", error.message);
    return [];
  }
  return ((data ?? []) as unknown as EditionRow[]).map((row): SeriesEdition => toEdition(row));
}

export type SeriesLink = { name: string; handle: string; editions: number };

/**
 * FR-SER-2: "Part of {series} · N editions" for an event hosted by an event_series page. N counts
 * distinct years across approved stories and approved hosted events. Cookie-less (ISR-safe).
 */
export async function getSeriesLink(hostPageId: string): Promise<SeriesLink | null> {
  const supabase = createPublicClient();
  const { data: page } = await supabase
    .from("pages")
    .select("name, handle, type")
    .eq("id", hostPageId)
    .eq("status", "approved")
    .maybeSingle();
  if (!page || page.type !== "event_series") return null;

  const [stories, events] = await Promise.all([
    supabase.from("series_editions").select("year").eq("page_id", hostPageId).eq("status", "approved").limit(30),
    supabase
      .from("events")
      .select("starts_at")
      .eq("host_page_id", hostPageId)
      .eq("status", "approved")
      .is("removed_at", null)
      .is("cancelled_at", null)
      .limit(200),
  ]);
  const years = new Set<number>();
  for (const row of (stories.data ?? []) as { year: number }[]) years.add(row.year);
  for (const row of (events.data ?? []) as { starts_at: string }[]) {
    // Asia/Colombo is UTC+05:30 all year (C-4).
    years.add(new Date(Date.parse(row.starts_at) + 5.5 * 3600 * 1000).getUTCFullYear());
  }
  return { name: page.name, handle: page.handle, editions: Math.max(1, years.size) };
}

export type SeriesPastEvent = { id: string; title: string; startsAt: string };

export type SeriesManageInfo = {
  page: MyPage;
  editions: ManagedSeriesEdition[];
  /** The page's ended events, for an entry's optional event link (FR-SER-3). */
  pastEvents: SeriesPastEvent[];
};

/**
 * FR-SER-3: a series page and all of its entries (pending and rejected too) for a page member.
 * Dynamic routes only: reads the session. Returns null unless the caller is a member of an
 * event_series page with this handle.
 */
export async function getSeriesManageInfo(handle: string): Promise<SeriesManageInfo | null> {
  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) return null;

  const { data: myPages } = await supabase.rpc("my_pages").select("id, handle, name, type");
  const pages = (Array.isArray(myPages) ? myPages : myPages ? [myPages] : []) as MyPage[];
  const page = pages.find((p) => p.handle === handle.toLowerCase());
  if (!page || page.type !== "event_series") return null;

  const [editionsRes, eventsRes] = await Promise.all([
    supabase
      .from("series_editions")
      .select(EDITION_SELECT)
      .eq("page_id", page.id)
      .order("year", { ascending: false })
      .limit(30),
    supabase
      .from("events")
      .select("id, title, starts_at")
      .eq("host_page_id", page.id)
      .eq("status", "approved")
      .is("removed_at", null)
      .lte("ends_at", new Date().toISOString())
      .order("starts_at", { ascending: false })
      .limit(50),
  ]);
  if (editionsRes.error) console.error("getSeriesManageInfo failed:", editionsRes.error.message);
  return {
    page,
    editions: ((editionsRes.data ?? []) as unknown as EditionRow[]).map(toEdition),
    pastEvents: ((eventsRes.data ?? []) as { id: string; title: string; starts_at: string }[]).map((e) => ({
      id: e.id,
      title: e.title,
      startsAt: e.starts_at,
    })),
  };
}
