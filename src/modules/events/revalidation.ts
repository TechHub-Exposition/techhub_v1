import "server-only";
import { revalidatePath } from "next/cache";
import { pingIndexNow } from "./indexnow";

const LANDING_ROUTE_PATTERNS = [
  "/events/in/[city]",
  "/events/topic/[topic]",
  "/events/[type]",
  "/events/[type]/[subtype]",
  "/events/[type]/in/[city]",
  "/events/[type]/in/[city]/[month]",
  "/i/[slug]",
];

/** FR-SEO-5: one route handler serves the sitemap index and every per-type event sitemap. */
const SITEMAP_ROUTE_PATTERN = "/sitemaps/[name]";

/** The calendar shows every approved event in a month, past ones included. */
const CALENDAR_ROUTE_PATTERNS = ["/calendar", "/calendar/[month]"];

export type RevalidatePublishedEventParams = {
  slug?: string;
  slugs?: string[];
  pageHandle?: string;
  pageHandles?: string[];
  /** Submitter profiles: `/u/[handle]` lists their events and hosted count (FR-PRO-2). */
  profileHandle?: string;
  profileHandles?: string[];
};

/**
 * FR-VER-2, FR-VER-3, FR-VER-6: Refreshes cached public routes within 60 s whenever an event
 * is auto-published, updated without review, or unpublished by an admin. On-demand only: ISR
 * timers stay at 3600 so the shared KV write budget is not spent on reloading every page.
 * Also pings IndexNow with the same URLs (FR-SEO-14, NFR-SEO-3); a no-op outside production.
 */
export function revalidatePublishedEvent(params: RevalidatePublishedEventParams = {}): void {
  const slugs = new Set(params.slugs ?? []);
  if (params.slug) slugs.add(params.slug);
  const pageHandles = new Set(params.pageHandles ?? []);
  if (params.pageHandle) pageHandles.add(params.pageHandle);
  const profileHandles = new Set(params.profileHandles ?? []);
  if (params.profileHandle) profileHandles.add(params.profileHandle);

  const changed = new Set<string>(["/"]);
  revalidatePath("/");
  revalidatePath("/search/browse");
  revalidatePath("/explore");
  // Landing pages list events by facet, so any publish, edit, cancel or unpublish can change them
  // (NFR-SEO-3). Patterns refresh lazily: nothing is rewritten until a page is next requested.
  for (const pattern of LANDING_ROUTE_PATTERNS) revalidatePath(pattern, "page");
  // Sitemaps list every approved event with its lastmod, so any publish, edit, cancel or unpublish
  // can change them (FR-SEO-5, NFR-SEO-3). Lazy like the landing patterns.
  revalidatePath(SITEMAP_ROUTE_PATTERN, "page");
  for (const pattern of CALENDAR_ROUTE_PATTERNS) revalidatePath(pattern, "page");
  for (const slug of slugs) {
    if (!slug) continue;
    revalidatePath(`/e/${slug}`);
    changed.add(`/e/${slug}`);
  }
  for (const handle of pageHandles) {
    if (!handle) continue;
    revalidatePath(`/p/${handle}`);
    changed.add(`/p/${handle}`);
  }
  for (const handle of profileHandles) {
    if (handle) revalidatePath(`/u/${handle}`);
  }

  // /u/ profiles are noindex (FR-SEO-17), so they are revalidated but not submitted.
  pingIndexNow(changed, slugs);
}
