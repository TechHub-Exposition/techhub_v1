"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createUserClient } from "@/lib/supabase/server";
import { messages } from "@/lib/messages/en";
import { listNotifications, type NotificationFilter, type NotificationRow } from "./queries";

export type ActionResult<T = void> =
  | (T extends void ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string };

const idsSchema = z.array(z.number().int().positive()).max(200).nullable();

/**
 * FR-NOTIF-7: mark some (or, with null, all) of the caller's own unread rows read.
 * mark_notifications_read() takes no user_id - RLS and the RPC both scope it to auth.uid().
 */
export async function markNotificationsReadAction(ids: number[] | null): Promise<ActionResult> {
  const parsed = idsSchema.safeParse(ids);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) return { ok: false, error: messages.errors.authRequired };

  const { error } = await supabase.rpc("mark_notifications_read", { p_ids: parsed.data });
  if (error) return { ok: false, error: messages.errors.generic };
  revalidatePath("/me/notifications");
  return { ok: true };
}

const idSchema = z.number().int().positive();

/** FR-NOTIF-7: delete one of the caller's own notifications. */
export async function deleteNotificationAction(id: number): Promise<ActionResult> {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) return { ok: false, error: messages.errors.authRequired };

  const { error } = await supabase.rpc("delete_notifications", { p_ids: [parsed.data] });
  if (error) return { ok: false, error: messages.errors.generic };
  revalidatePath("/me/notifications");
  return { ok: true };
}

/** FR-NOTIF-7: "Clear all" - every one of the caller's own notifications, confirmed in-page. */
export async function clearAllNotificationsAction(): Promise<ActionResult> {
  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) return { ok: false, error: messages.errors.authRequired };

  const { error } = await supabase.rpc("delete_notifications", { p_ids: null });
  if (error) return { ok: false, error: messages.errors.generic };
  revalidatePath("/me/notifications");
  return { ok: true };
}

/**
 * FR-NOTIF-4: the "Notify me about" card's own Event reminders toggle, so it can be flipped from
 * /me/notifications without a trip through the full profile form (#205; the same field is also on
 * the profile editor, #203's own requirement - both just update profile_private.notify_reminders).
 */
export async function updateNotifyRemindersAction(value: boolean): Promise<ActionResult> {
  const parsed = z.boolean().safeParse(value);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) return { ok: false, error: messages.errors.authRequired };

  const { error } = await supabase
    .from("profile_private")
    .update({ notify_reminders: parsed.data })
    .eq("user_id", claims.claims.sub);
  if (error) return { ok: false, error: messages.errors.generic };
  revalidatePath("/me/notifications");
  return { ok: true };
}

const loadMoreSchema = z.object({
  filter: z.enum(["all", "unread", "events", "replies", "pages"]),
  cursor: z.number().int().positive(),
});

/** FR-NOTIF-7: "Load more" - the next keyset page for the client-side continuation. */
export async function loadMoreNotificationsAction(
  input: z.input<typeof loadMoreSchema>,
): Promise<ActionResult<{ rows: NotificationRow[]; nextCursor: number | null }>> {
  const parsed = loadMoreSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) return { ok: false, error: messages.errors.authRequired };

  const { rows, nextCursor } = await listNotifications(parsed.data.filter as NotificationFilter, parsed.data.cursor);
  return { ok: true, rows, nextCursor };
}
