/**
 * FR-ADM-8 (reports queue), FR-VER-7 (resolution): admin view of open reports. Pure: no server or
 * client imports, so the Server Actions, the UI and tests share it.
 */
import { z } from "zod";
import { postgresId } from "@/lib/postgres-id";

/** Mirrors public.resolve_report's valid (target_type, action) combinations. */
export const resolveReportSchema = z.discriminatedUnion("targetType", [
  z.object({
    targetType: z.literal("event"),
    targetId: postgresId,
    action: z.enum(["actioned", "dismiss"]),
  }),
  z.object({
    targetType: z.literal("comment"),
    targetId: z.uuid(),
    action: z.enum(["hide", "dismiss"]),
  }),
]);
export type ResolveReportInput = z.output<typeof resolveReportSchema>;

export type AdminReportItem = {
  id: number;
  reporterHandle: string | null;
  reason: string;
  note: string | null;
  createdAt: string;
};

/** One row per reported target (event or comment): resolve_report closes every open report on it at once. */
export type AdminReportGroup = {
  targetType: "event" | "comment";
  targetId: string;
  priority: "normal" | "high";
  eventTitle: string | null;
  eventSlug: string | null;
  /** For a comment target only: whether it's currently hidden (FR-CMT-10's "Unhide" action). */
  commentHidden: boolean | null;
  items: AdminReportItem[];
};
