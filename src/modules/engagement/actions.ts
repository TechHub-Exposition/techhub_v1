"use server";
import { messages } from "@/lib/messages/en";
import { createUserClient } from "@/lib/supabase/server";
import { reportEventSchema, type ReportEventInput } from "./reports";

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
