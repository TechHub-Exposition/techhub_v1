/**
 * Validation and row shapes for the admin approval queue (FR-ADM-2..7). Pure: no server or
 * client imports, so the Server Actions, the UI and tests share it.
 */
import { z } from "zod";

export const approveEventSchema = z.object({ eventId: z.string().uuid() });
export type ApproveEventInput = z.output<typeof approveEventSchema>;

export const rejectEventSchema = z.object({
  eventId: z.string().uuid(),
  reason: z.string().trim().min(1).max(1000),
});
export type RejectEventInput = z.output<typeof rejectEventSchema>;

export const approvePageSchema = z.object({ pageId: z.string().uuid() });
export type ApprovePageInput = z.output<typeof approvePageSchema>;

export const rejectPageSchema = z.object({
  pageId: z.string().uuid(),
  reason: z.string().trim().min(1).max(1000),
});
export type RejectPageInput = z.output<typeof rejectPageSchema>;

export const mergePageSchema = z
  .object({ fromId: z.string().uuid(), toId: z.string().uuid() })
  .refine((v) => v.fromId !== v.toId, { message: "same_page", path: ["toId"] });
export type MergePageInput = z.output<typeof mergePageSchema>;

export const linkPageInstitutionSchema = z.object({
  pageId: z.string().uuid(),
  institutionId: z.string().uuid().nullable(),
});
export type LinkPageInstitutionInput = z.output<typeof linkPageInstitutionSchema>;

export type EventQueueItem = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  startsAt: string;
  endsAt: string;
  mode: string;
  venueName: string | null;
  city: string | null;
  registrationUrl: string | null;
  registrationMode: string;
  coverPath: string | null;
  createdAt: string;
  submitterHandle: string | null;
  hostPageName: string | null;
  hostInstitutionName: string | null;
  submitterNote: string | null;
  isResubmission: boolean;
  possibleDuplicate: boolean;
};

export type PageQueueItem = {
  id: string;
  handle: string;
  name: string;
  type: string;
  description: string;
  status: string;
  ownerHandle: string | null;
  institutionId: string | null;
  createdAt: string;
};
