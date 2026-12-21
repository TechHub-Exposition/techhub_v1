import { messages } from "@/lib/messages/en";

const m = messages.notificationsPage;

type TargetKind = "event" | "page" | "either" | null;

/**
 * Which id column (#200's event_id/page_id) a kind's target lives in, so a row whose target was
 * since deleted (the FK's on delete set null already nulled it) can show "no longer available"
 * instead of a broken link, without an extra join at read time.
 */
const TARGET_BY_KIND: Record<string, TargetKind> = {
  "page.approved": "page",
  "page.rejected": "page",
  "page.unpublished": "page",
  "page.verified": "page",
  "page.unverified": "page",
  "event.approved": "event",
  "event.rejected": "event",
  "event.unpublished": "event",
  "page.edit_approved": "page",
  "page.edit_rejected": "page",
  "page.member_added": "page",
  "page.owner_changed": "page",
  "transfer.started": "either",
  "transfer.accepted": "either",
  "transfer.declined": "either",
  "event.cancelled_for_you": "event",
  "event.rescheduled": "event",
  "event.tomorrow": "event",
  "comment.reply": "event",
  "comment.on_your_event": "event",
};

/**
 * `count` is only read by the two coalesced kinds #206 adds (comment.reply,
 * comment.on_your_event - "Asha and 4 others replied"); every other kind's template ignores it.
 */
export function notificationSentence(kind: string, params: Record<string, unknown>, count: number): string {
  const fn = m.kindText[kind];
  return fn ? fn(params, count) : m.genericFallback;
}

export function notificationQuote(kind: string, params: Record<string, unknown>): string | null {
  const fn = m.kindQuote[kind];
  return fn ? fn(params) : null;
}

export function isTargetGone(kind: string, eventId: string | null, pageId: string | null): boolean {
  const target = TARGET_BY_KIND[kind] ?? null;
  if (target === "event") return !eventId;
  if (target === "page") return !pageId;
  if (target === "either") return !eventId && !pageId;
  return false;
}

export function notificationActionLabel(kind: string): string {
  if (kind === "transfer.started") return m.actionReviewTransfer;
  if (kind === "page.rejected" || kind === "page.edit_rejected" || kind === "event.rejected" || kind === "event.unpublished") {
    return m.actionResubmit;
  }
  if (kind.startsWith("event.")) return m.actionViewEvent;
  return m.actionView;
}

/** One of four broad shapes (#199's diagram), each with its own badge color via CSS. */
export function notificationIconGroup(kind: string): "event" | "page" | "person" | "comment" {
  if (kind.startsWith("event.")) return "event";
  if (kind.startsWith("comment.")) return "comment";
  if (kind.startsWith("page.") || kind.startsWith("transfer.") || kind.startsWith("organiser_request.")) return "page";
  return "person";
}
