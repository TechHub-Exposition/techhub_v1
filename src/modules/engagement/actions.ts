"use server";
import { messages } from "@/lib/messages/en";
import { createUserClient } from "@/lib/supabase/server";
import { reportCommentSchema, reportEventSchema, type ReportCommentInput, type ReportEventInput } from "./reports";
import {
  clearReactionSchema,
  getMyReactionSchema,
  getMyReactionsSchema,
  setReactionSchema,
  type ClearReactionInput,
  type GetMyReactionInput,
  type GetMyReactionsInput,
  type ReactionKind,
  type SetReactionInput,
} from "./reactions";
import {
  commentIdSchema,
  mapCommentRow,
  postCommentSchema,
  type CommentIdInput,
  type CommentRow,
  type PostCommentInput,
} from "./comments";

export type ActionResult<T = void> =
  | (T extends void ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string; field?: string };

function mapReportError(error: { code?: string; message?: string } | null, kind: "event" | "comment" = "event"): string {
  if (!error) return messages.errors.generic;
  console.error("report action failed", error.code, error.message);
  if (error.code === "23505") return kind === "comment" ? messages.comments.alreadyReported : messages.report.alreadyReported;
  if (error.code === "P0001" || error.message?.includes("rate_limited")) {
    return messages.report.rateLimited;
  }
  if (error.code === "P0002" || error.message?.includes("not_found")) return messages.errors.notFound;
  if (error.code === "42501" || error.message?.includes("forbidden")) return messages.errors.forbidden;
  return messages.errors.generic;
}

/** FR-VER-7: one report per user per event; public.reports' own trigger rate-limits and flags priority. */
export async function reportEventAction(input: ReportEventInput): Promise<ActionResult> {
  const parsed = reportEventSchema.safeParse(input);
  if (!parsed.success) {
    const path = parsed.error.issues[0]?.path[0];
    return {
      ok: false,
      error: messages.errors.invalidInput,
      ...(typeof path === "string" ? { field: path } : {}),
    };
  }

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { eventId, reason, note } = parsed.data;
  const { error } = await supabase
    .from("reports")
    .insert({ target_type: "event", target_id: eventId, reason, note: note ?? null });
  if (error) return { ok: false, error: mapReportError(error) };
  return { ok: true };
}

function mapReactionError(error: { message?: string } | null): string {
  if (!error) return messages.errors.generic;
  console.error("reaction action failed", error.message);
  if (error.message?.includes("event_not_open")) return messages.errors.notApproved;
  if (error.message?.includes("forbidden")) return messages.errors.forbidden;
  return messages.errors.generic;
}

/**
 * FR-RX-1, FR-RX-2: set (or switch) the caller's reaction. private.reactions_before() sets
 * user_id and rejects a reaction on an event that isn't approved and still running (FR-RX-5).
 * The table's PRIMARY KEY (user_id, event_id) is what keeps this at one row per user per event.
 */
export async function setReactionAction(input: SetReactionInput): Promise<ActionResult> {
  const parsed = setReactionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { eventId, kind } = parsed.data;
  const { error: updateError, count } = await supabase
    .from("reactions")
    .update({ kind }, { count: "exact" })
    .eq("event_id", eventId);
  if (updateError) return { ok: false, error: mapReactionError(updateError) };
  if (count === 0) {
    const { error: insertError } = await supabase.from("reactions").insert({ event_id: eventId, kind });
    if (insertError) return { ok: false, error: mapReactionError(insertError) };
  }
  return { ok: true };
}

/** Undo: delete the caller's own reaction, if any. */
export async function clearReactionAction(input: ClearReactionInput): Promise<ActionResult> {
  const parsed = clearReactionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { error } = await supabase.from("reactions").delete().eq("event_id", parsed.data.eventId);
  if (error) return { ok: false, error: mapReactionError(error) };
  return { ok: true };
}

/** FR-RX-3: the caller's own reaction is readable only by them - never through table access elsewhere. */
export async function getMyReactionAction(
  input: GetMyReactionInput,
): Promise<ActionResult<{ kind: ReactionKind | null }>> {
  const parsed = getMyReactionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: true, kind: null };
  }

  const { data, error } = await supabase
    .from("reactions")
    .select("kind")
    .eq("event_id", parsed.data.eventId)
    .maybeSingle();
  if (error) return { ok: false, error: mapReactionError(error) };
  return { ok: true, kind: (data as { kind: ReactionKind } | null)?.kind ?? null };
}

/** FR-RX-3: the caller's reactions for several events at once; RLS returns only their own rows. */
export async function getMyReactionsAction(
  input: GetMyReactionsInput,
): Promise<ActionResult<{ kinds: Record<string, ReactionKind> }>> {
  const parsed = getMyReactionsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (authError || !userId) return { ok: true, kinds: {} };

  const { data, error } = await supabase
    .from("reactions")
    .select("event_id, kind")
    .eq("user_id", userId)
    .in("event_id", parsed.data.eventIds);
  if (error) return { ok: false, error: mapReactionError(error) };
  const kinds: Record<string, ReactionKind> = {};
  for (const row of (data ?? []) as { event_id: string; kind: ReactionKind }[]) kinds[row.event_id] = row.kind;
  return { ok: true, kinds };
}

function mapCommentError(error: { code?: string; message?: string } | null): string {
  if (!error) return messages.errors.generic;
  console.error("comment action failed", error.code, error.message);
  if (error.message?.includes("rate_limited")) return messages.comments.rateLimited;
  if (error.message?.includes("comments_closed")) return messages.comments.closed;
  if (error.code === "22023" || error.message?.includes("invalid_parent")) return messages.errors.invalidInput;
  if (error.code === "42501" || error.message?.includes("forbidden")) return messages.errors.forbidden;
  return messages.errors.generic;
}

/**
 * FR-CMT-1, FR-CMT-5, FR-CMT-11: post a top-level comment or a reply. private.comments_before_insert()
 * sets author_id, enforces the reply depth, rate limits and the open/closed window server-side; this
 * is only ever a second line of defense against a direct REST call.
 */
export async function postCommentAction(
  input: PostCommentInput,
): Promise<ActionResult<{ comment: CommentRow }>> {
  const parsed = postCommentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { eventId, parentId, body } = parsed.data;
  const [{ data, error }, { data: profile }] = await Promise.all([
    supabase
      .from("comments")
      .insert({ event_id: eventId, parent_id: parentId ?? null, body })
      .select("id, parent_id, author_id, hidden, deleted_at, created_at")
      .single(),
    supabase.from("profiles").select("handle, display_name, avatar_url").eq("id", claims.claims.sub).single(),
  ]);
  if (error || !data) return { ok: false, error: mapCommentError(error) };

  const row = data as {
    id: string;
    parent_id: string | null;
    author_id: string | null;
    hidden: boolean;
    deleted_at: string | null;
    created_at: string;
  };
  const authorProfile = profile as { handle: string; display_name: string | null; avatar_url: string | null } | null;
  return {
    ok: true,
    comment: mapCommentRow({
      id: row.id,
      parent_id: row.parent_id,
      author_id: row.author_id,
      author_handle: authorProfile?.handle ?? null,
      author_display_name: authorProfile?.display_name ?? null,
      author_avatar_url: authorProfile?.avatar_url ?? null,
      body,
      hidden: row.hidden,
      deleted: row.deleted_at !== null,
      created_at: row.created_at,
      // The poster can't be the event's owner/admin and only just posted this, so neither badge
      // applies yet even when true - matching list_comments would need another round trip for a
      // badge on your own fresh comment; CommentSection resyncs this from the server shortly after.
      is_organiser: false,
      is_admin: false,
    }),
  };
}

/** FR-CMT-6: soft delete - the author only, enforced again by public.delete_comment itself. */
export async function deleteCommentAction(input: CommentIdInput): Promise<ActionResult> {
  const parsed = commentIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { error } = await supabase.rpc("delete_comment", { p_comment_id: parsed.data.commentId });
  if (error) return { ok: false, error: mapCommentError(error) };
  return { ok: true };
}

/** FR-CMT-9: the event owner (incl. host page owner) or an admin - enforced again by hide_comment. */
export async function hideCommentAction(input: CommentIdInput): Promise<ActionResult> {
  const parsed = commentIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { error } = await supabase.rpc("hide_comment", { p_comment_id: parsed.data.commentId });
  if (error) return { ok: false, error: mapCommentError(error) };
  return { ok: true };
}

/** FR-CMT-7: report a comment; public.reports' own trigger rate-limits (20/day for comments). */
export async function reportCommentAction(input: ReportCommentInput): Promise<ActionResult> {
  const parsed = reportCommentSchema.safeParse(input);
  if (!parsed.success) {
    const path = parsed.error.issues[0]?.path[0];
    return {
      ok: false,
      error: messages.errors.invalidInput,
      ...(typeof path === "string" ? { field: path } : {}),
    };
  }

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { commentId, reason, note } = parsed.data;
  const { error } = await supabase
    .from("reports")
    .insert({ target_type: "comment", target_id: commentId, reason, note: note ?? null });
  if (error) return { ok: false, error: mapReportError(error, "comment") };
  return { ok: true };
}
