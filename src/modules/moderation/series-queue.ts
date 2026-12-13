import "server-only";
import { createUserClient } from "@/lib/supabase/server";

export type SeriesStoryQueueItem = {
  id: string;
  year: number;
  title: string;
  heldOn: string | null;
  coverPath: string | null;
  story: string | null;
  stats: { label: string; value: string }[];
  highlight: string | null;
  photoAlbumUrl: string | null;
  recapUrl: string | null;
  updatedAt: string;
  series: { name: string; handle: string; verified: boolean } | null;
};

type Row = {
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
  updated_at: string;
  page: { name: string; handle: string; verified: boolean } | null;
};

/**
 * FR-SER-4: pending past-edition stories with their series name, oldest first. RLS lets admins
 * read every entry; for anyone else this returns only their own pages' entries, and the review
 * RPC refuses them anyway.
 */
export async function listPendingSeriesStories(): Promise<SeriesStoryQueueItem[]> {
  const supabase = await createUserClient();
  const { data, error } = await supabase
    .from("series_editions")
    .select(
      "id, year, title, held_on, cover_path, story, stats, highlight, photo_album_url, recap_url, updated_at, page:pages(name, handle, verified)",
    )
    .eq("status", "pending")
    .order("updated_at", { ascending: true })
    .limit(100);
  if (error) {
    console.error("listPendingSeriesStories failed:", error.message);
    return [];
  }
  return ((data ?? []) as unknown as Row[]).map((r) => ({
    id: r.id,
    year: r.year,
    title: r.title,
    heldOn: r.held_on,
    coverPath: r.cover_path,
    story: r.story,
    stats: Array.isArray(r.stats) ? (r.stats as { label: string; value: string }[]) : [],
    highlight: r.highlight,
    photoAlbumUrl: r.photo_album_url,
    recapUrl: r.recap_url,
    updatedAt: r.updated_at,
    series: r.page,
  }));
}
