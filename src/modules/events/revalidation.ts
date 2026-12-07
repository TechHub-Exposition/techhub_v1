import "server-only";
import { revalidatePath } from "next/cache";
import { pingIndexNow } from "./indexnow";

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
  pingIndexNow(changed);
}
