import "server-only";
import { createUserClient } from "@/lib/supabase/server";
import { NOTIFICATION_FILTERS, type NotificationFilter, type NotificationRow } from "./types";

export { NOTIFICATION_FILTERS, type NotificationFilter, type NotificationRow };

const EVENT_KINDS = ["event.approved", "event.rejected", "event.unpublished", "event.cancelled_for_you", "event.rescheduled", "event.tomorrow"];
const REPLY_KINDS = ["comment.reply", "comment.on_your_event"];
const PAGE_KINDS = [
  "page.approved", "page.rejected", "page.unpublished", "page.verified", "page.unverified",
  "page.edit_approved", "page.edit_rejected", "page.member_added", "page.owner_changed",
  "transfer.started", "transfer.accepted", "transfer.declined",
  "organiser_request.approved", "organiser_request.declined",
];

const PAGE_SIZE = 30;

/**
 * FR-NOTIF-7: newest-first, keyset on id. The filter pills map to kind groups here, in the query,
 * not client-side (#205's own requirement) - "Unread" is a flag, the rest are an `in (...)` list.
 */
export async function listNotifications(
  filter: NotificationFilter,
  cursor?: number | null,
): Promise<{ rows: NotificationRow[]; nextCursor: number | null }> {
  const supabase = await createUserClient();
  let query = supabase
    .from("notifications")
    .select("id, kind, params, link, event_id, page_id, count, created_at, read_at")
    .order("id", { ascending: false })
    .limit(PAGE_SIZE + 1);
  if (cursor) query = query.lt("id", cursor);
  if (filter === "unread") query = query.is("read_at", null);
  else if (filter === "events") query = query.in("kind", EVENT_KINDS);
  else if (filter === "replies") query = query.in("kind", REPLY_KINDS);
  else if (filter === "pages") query = query.in("kind", PAGE_KINDS);

  const { data, error } = await query;
  if (error) throw new Error(`listNotifications failed: ${error.code ?? error.message}`);

  const raw = (data ?? []) as {
    id: number; kind: string; params: Record<string, unknown> | null; link: string | null;
    event_id: string | null; page_id: string | null; count: number; created_at: string; read_at: string | null;
  }[];
  const hasMore = raw.length > PAGE_SIZE;
  const page = hasMore ? raw.slice(0, PAGE_SIZE) : raw;
  return {
    rows: page.map((r) => ({
      id: r.id,
      kind: r.kind,
      params: r.params ?? {},
      link: r.link,
      eventId: r.event_id,
      pageId: r.page_id,
      count: r.count,
      createdAt: r.created_at,
      readAt: r.read_at,
    })),
    nextCursor: hasMore ? page[page.length - 1]!.id : null,
  };
}

/** FR-NOTIF-7: the "Unread" pill's count. notification_unread_count() already scopes to the caller. */
export async function getUnreadCount(): Promise<number> {
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("notification_unread_count");
  if (error || typeof data !== "number") return 0;
  return data;
}

/**
 * FR-NOTIF-4: the "Notify me about" card's current Event reminders value. Filter by user: RLS on
 * profile_private also lets admins read every row, and maybeSingle() then errors (data null), so an
 * admin who turned reminders off would see the box checked again.
 */
export async function getNotifyRemindersPref(userId: string): Promise<boolean> {
  const supabase = await createUserClient();
  const { data } = await supabase.from("profile_private").select("notify_reminders").eq("user_id", userId).maybeSingle();
  return (data as { notify_reminders: boolean } | null)?.notify_reminders ?? true;
}

/**
 * FR-NOTIF-7: "Opening the page marks the shown rows read" - called once from the page itself on
 * load, with the ids it just fetched (still showing their original, pre-mark readAt for this one
 * render, so the "New" group and dot reflect what was actually new on this visit). No
 * revalidatePath here: unlike the mark-all/delete/clear Server Actions a client button triggers,
 * this runs inside the page's own render, where revalidating the path being rendered doesn't apply.
 */
export async function markShownRead(ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  const supabase = await createUserClient();
  await supabase.rpc("mark_notifications_read", { p_ids: ids });
}
