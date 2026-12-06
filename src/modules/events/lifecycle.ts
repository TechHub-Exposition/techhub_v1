/**
 * Pure status predicates for the public-cache contract (FR-VER-2, FR-VER-3). The database triggers
 * decide the status; these helpers only describe when the cached public routes need refreshing.
 */

export type EventLifecycleSnapshot = { status: string };

/** FR-VER-2: an insert that comes back approved (admin or auto-published) is live immediately. */
export function publishedOnInsert(after: EventLifecycleSnapshot): boolean {
  return after.status === "approved";
}

/** FR-VER-3: an edit of an approved event that stays approved published without re-review. */
export function publishedWithoutReview(
  before: EventLifecycleSnapshot,
  after: EventLifecycleSnapshot,
): boolean {
  return before.status === "approved" && after.status === "approved";
}

/**
 * An approved event that left the public site (re-review, rejection, unpublish) must drop out of
 * the cache now, not on the next hourly ISR refresh.
 */
export function unpublishedByEdit(
  before: EventLifecycleSnapshot,
  after: EventLifecycleSnapshot,
): boolean {
  return before.status === "approved" && after.status !== "approved";
}

/** Either direction of an edit that changes what the public routes should show. */
export function needsPublicRevalidation(
  before: EventLifecycleSnapshot,
  after: EventLifecycleSnapshot,
): boolean {
  return publishedWithoutReview(before, after) || unpublishedByEdit(before, after);
}
