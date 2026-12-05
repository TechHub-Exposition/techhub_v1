import "server-only";
import { revalidatePath } from "next/cache";

/**
 * FR-VER-2, FR-VER-3, FR-VER-6: Refreshes cached public routes within 60 s whenever an event
 * is auto-published, updated without review, or unpublished by an admin.
 */
export function revalidatePublishedEvent(params: {
  slug?: string;
  slugs?: string[];
  pageHandle?: string;
} = {}): void {
  revalidatePath("/");
  if (params.slug) {
    revalidatePath(`/e/${params.slug}`);
  }
  if (params.slugs) {
    for (const s of params.slugs) {
      revalidatePath(`/e/${s}`);
    }
  }
  if (params.pageHandle) {
    revalidatePath(`/p/${params.pageHandle}`);
  }
}
