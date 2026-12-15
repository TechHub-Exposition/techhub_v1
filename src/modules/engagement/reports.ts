/**
 * FR-VER-7: report an event. Pure: no server or client imports, so the Server Action and the
 * report dialog share it. public.reports' own CHECK constraints are the source of truth; this
 * schema only needs to match them closely enough that a bad submission fails client-side first.
 */
import { z } from "zod";
import { postgresId } from "@/lib/postgres-id";

export const EVENT_REPORT_REASONS = ["scam", "wrong_info", "spam", "duplicate", "other"] as const;
export type EventReportReason = (typeof EVENT_REPORT_REASONS)[number];

export const reportEventSchema = z
  .object({
    eventId: postgresId,
    reason: z.enum(EVENT_REPORT_REASONS),
    note: z.string().trim().max(500).optional(),
  })
  .refine((v) => v.reason !== "other" || (v.note?.length ?? 0) > 0, {
    message: "note_required",
    path: ["note"],
  });
export type ReportEventInput = z.output<typeof reportEventSchema>;

/** FR-CMT-7: report a comment. Mirrors public.reports' CHECK for target_type = 'comment'. */
export const COMMENT_REPORT_REASONS = ["spam", "harassment", "misinformation", "other"] as const;
export type CommentReportReason = (typeof COMMENT_REPORT_REASONS)[number];

export const reportCommentSchema = z
  .object({
    commentId: z.uuid(),
    reason: z.enum(COMMENT_REPORT_REASONS),
    note: z.string().trim().max(500).optional(),
  })
  .refine((v) => v.reason !== "other" || (v.note?.length ?? 0) > 0, {
    message: "note_required",
    path: ["note"],
  });
export type ReportCommentInput = z.output<typeof reportCommentSchema>;
