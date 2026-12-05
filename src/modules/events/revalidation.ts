import "server-only";
import { revalidatePath } from "next/cache";

/**
 * FR-VER-2, FR-VER-3, FR-VER-6: Refreshes cached public routes within 60 s whenever an event
 * is auto-published, updated without review, or unpublished by an admin.
 */
<<<<<<< HEAD
export function revalidatePublishedEvent(params: {
  slug?: string;
  pageHandle?: string;
} = {}): void {
=======
export function revalidatePublishedEvent(
  params: {
    slug?: string;
    slugs?: string[];
    pageHandle?: string;
  } = {},
): void {
>>>>>>> f6494409b55491995e52f87840183f70b408f070
  revalidatePath("/");
  if (params.slug) {
    revalidatePath(`/e/${params.slug}`);
  }
<<<<<<< HEAD
=======
  for (const s of params.slugs ?? []) {
    revalidatePath(`/e/${s}`);
  }
>>>>>>> f6494409b55491995e52f87840183f70b408f070
  if (params.pageHandle) {
    revalidatePath(`/p/${params.pageHandle}`);
  }
}
