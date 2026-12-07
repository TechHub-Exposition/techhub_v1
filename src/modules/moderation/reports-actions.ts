"use server";
import { z } from "zod";
import { messages } from "@/lib/messages/en";
import { createUserClient } from "@/lib/supabase/server";
import { resolveReportSchema, type AdminReportGroup, type ResolveReportInput } from "./reports";

export type ActionResult<T = void> =
  | (T extends void ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string };

function mapReportsError(rawMessage: string | undefined): string {
  const msg = rawMessage ?? "";
  if (msg) console.error("reports action failed", msg);
  if (msg.includes("forbidden")) return messages.errors.forbidden;
  if (msg.includes("invalid_action")) return messages.errors.invalidInput;
  return messages.errors.generic;
}

type ReportRow = {
  id: number;
  target_type: "event" | "comment";
  target_id: string;
  reason: string;
  note: string | null;
  priority: "normal" | "high";
  created_at: string;
  reporter: { handle: string } | null;
};

/** FR-ADM-8: open reports, grouped by target, high priority first then oldest first. */
export async function listOpenReports(): Promise<ActionResult<{ groups: AdminReportGroup[] }>> {
  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { data, error } = await supabase
    .from("reports")
    .select("id, target_type, target_id, reason, note, priority, created_at, reporter:profiles!reports_reporter_id_fkey(handle)")
    .eq("status", "open")
    .order("created_at", { ascending: true });
  if (error) return { ok: false, error: mapReportsError(error.message) };

  const rows = (data ?? []) as unknown as ReportRow[];

  const eventIds = new Set(rows.filter((r) => r.target_type === "event").map((r) => r.target_id));
  const commentIds = [...new Set(rows.filter((r) => r.target_type === "comment").map((r) => r.target_id))];
  const commentById = new Map<string, { event_id: string; hidden: boolean }>();
  if (commentIds.length > 0) {
    const { data: comments } = await supabase.from("comments").select("id, event_id, hidden").in("id", commentIds);
    for (const c of (comments ?? []) as { id: string; event_id: string; hidden: boolean }[]) {
      commentById.set(c.id, { event_id: c.event_id, hidden: c.hidden });
      eventIds.add(c.event_id);
    }
  }

  const eventById = new Map<string, { title: string; slug: string }>();
  if (eventIds.size > 0) {
    const { data: events } = await supabase.from("events").select("id, title, slug").in("id", [...eventIds]);
    for (const e of (events ?? []) as { id: string; title: string; slug: string }[]) {
      eventById.set(e.id, { title: e.title, slug: e.slug });
    }
  }

  const groupByKey = new Map<string, AdminReportGroup>();
  for (const row of rows) {
    const key = `${row.target_type}:${row.target_id}`;
    const comment = row.target_type === "comment" ? commentById.get(row.target_id) : undefined;
    const event = row.target_type === "event" ? eventById.get(row.target_id) : comment ? eventById.get(comment.event_id) : undefined;
    let group = groupByKey.get(key);
    if (!group) {
      group = {
        targetType: row.target_type,
        targetId: row.target_id,
        priority: row.priority,
        eventTitle: event?.title ?? null,
        eventSlug: event?.slug ?? null,
        commentHidden: comment?.hidden ?? null,
        items: [],
      };
      groupByKey.set(key, group);
    }
    if (row.priority === "high") group.priority = "high";
    group.items.push({
      id: row.id,
      reporterHandle: row.reporter?.handle ?? null,
      reason: row.reason,
      note: row.note,
      createdAt: row.created_at,
    });
  }

  const groups = [...groupByKey.values()].sort((a, b) => {
    if (a.priority !== b.priority) return a.priority === "high" ? -1 : 1;
    return a.items[0].createdAt.localeCompare(b.items[0].createdAt);
  });

  return { ok: true, groups };
}

/** FR-VER-7: resolve every open report on a target at once, via public.resolve_report. */
export async function resolveReportAction(input: ResolveReportInput): Promise<ActionResult> {
  const parsed = resolveReportSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { error } = await supabase.rpc("resolve_report", {
    p_target_type: parsed.data.targetType,
    p_target_id: parsed.data.targetId,
    p_action: parsed.data.action,
  });
  if (error) return { ok: false, error: mapReportsError(error.message) };
  return { ok: true };
}

/**
 * FR-CMT-10: reverse a hide. Not part of resolve_report (which closes reports; it doesn't also
 * touch visibility), since this comment may have been hidden directly by the event owner outside
 * any report at all - so this also dismisses whatever open reports remain on it, same as a normal
 * review decision would.
 */
const unhideCommentReportSchema = z.object({ targetId: z.uuid() });

export async function unhideCommentReportAction(input: { targetId: string }): Promise<ActionResult> {
  const parsed = unhideCommentReportSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };
  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { error: unhideError } = await supabase.rpc("unhide_comment", { p_comment_id: parsed.data.targetId });
  if (unhideError) return { ok: false, error: mapReportsError(unhideError.message) };

  const { error: dismissError } = await supabase.rpc("resolve_report", {
    p_target_type: "comment",
    p_target_id: parsed.data.targetId,
    p_action: "dismiss",
  });
  if (dismissError) return { ok: false, error: mapReportsError(dismissError.message) };
  return { ok: true };
}
