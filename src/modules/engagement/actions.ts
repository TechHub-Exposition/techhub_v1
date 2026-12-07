"use server";
import { messages } from "@/lib/messages/en";
import { createUserClient } from "@/lib/supabase/server";
import { reportEventSchema, type ReportEventInput } from "./reports";
import {
  clearReactionSchema,
  getMyReactionSchema,
  setReactionSchema,
  type ClearReactionInput,
  type GetMyReactionInput,
  type ReactionKind,
  type SetReactionInput,
} from "./reactions";

export type ActionResult<T = void> =
  | (T extends void ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string; field?: string };

function mapReportError(error: { code?: string; message?: string } | null): string {
  if (!error) return messages.errors.generic;
  console.error("report action failed", error.code, error.message);
  if (error.code === "23505") return messages.report.alreadyReported;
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
