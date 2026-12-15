// Only navigation metadata belongs in browser history. Re-fetch additional pages if
// the router discarded the feed, particularly for the signed-in Following view.
export type FeedReturn = { url: string; slug: string; top: number; view: "card" | "list"; pages: number };

export function readFeedReturn(state: unknown, url: string): FeedReturn | null {
  const saved = (state as { feedReturn?: FeedReturn } | null)?.feedReturn;
  if (!saved || saved.url !== url || typeof saved.slug !== "string" || !saved.slug ||
      !Number.isFinite(saved.top) || !Number.isInteger(saved.pages) || saved.pages < 0 ||
      (saved.view !== "card" && saved.view !== "list")) return null;
  // Bound automatic work on slow connections. Load more remains available.
  return { ...saved, pages: Math.min(saved.pages, 5) };
}
