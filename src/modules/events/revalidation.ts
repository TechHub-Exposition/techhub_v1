import "server-only";
import { revalidatePath } from "next/cache";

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
 */
export function revalidatePublishedEvent(params: RevalidatePublishedEventParams = {}): void {
  const slugs = new Set(params.slugs ?? []);
  if (params.slug) slugs.add(params.slug);
  const pageHandles = new Set(params.pageHandles ?? []);
  if (params.pageHandle) pageHandles.add(params.pageHandle);
  const profileHandles = new Set(params.profileHandles ?? []);
  if (params.profileHandle) profileHandles.add(params.profileHandle);

  revalidatePath("/");
  for (const slug of slugs) {
    if (slug) revalidatePath(`/e/${slug}`);
  }
  for (const handle of pageHandles) {
    if (handle) revalidatePath(`/p/${handle}`);
  }
  for (const handle of profileHandles) {
    if (handle) revalidatePath(`/u/${handle}`);
  }
}
