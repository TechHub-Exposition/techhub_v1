/**
 * Validation and row shapes for the admin approval queue (FR-ADM-2..7). Pure: no server or
 * client imports, so the Server Actions, the UI and tests share it.
 */
import { z } from "zod";
import { postgresId } from "@/lib/postgres-id";

export const approveEventSchema = z.object({ eventId: postgresId });
export type ApproveEventInput = z.output<typeof approveEventSchema>;

export const rejectEventSchema = z.object({
  eventId: postgresId,
  reason: z.string().trim().min(1).max(1000),
});
export type RejectEventInput = z.output<typeof rejectEventSchema>;

export const approvePageSchema = z.object({ pageId: z.string().uuid() });
/** FR-PAGE-3: apply or drop an owner's proposed edit to an approved page. */
export const approvePageEditSchema = approvePageSchema;
export const rejectPageEditSchema = z.object({ pageId: z.string().uuid(), reason: z.string().trim().min(3).max(1000) });
export type RejectPageEditInput = z.output<typeof rejectPageEditSchema>;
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
  type: string;
  subtype: string | null;
  title: string;
  summary: string;
  descriptionMd: string | null;
  startsAt: string;
  endsAt: string;
  mode: string;
  venueName: string | null;
  address: string | null;
  city: string | null;
  onlineUrl: string | null;
  registrationUrl: string | null;
  registrationMode: string;
  photoAlbumUrl: string | null;
  socialLinks: Record<string, string>;
  priceLkr: number | null;
  capacity: number | null;
  tags: string[];
  details: Record<string, unknown>;
  coverPath: string | null;
  createdAt: string;
  submitterHandle: string | null;
  hostPageName: string | null;
  hostInstitutionName: string | null;
  submitterNote: string | null;
  isResubmission: boolean;
  possibleDuplicate: boolean;
  previousSnapshot: Record<string, unknown> | null;
};

/** FR-ADM-2, DR-7: the admin-only note, read and set through get/set_admin_note. */
export const getAdminNoteSchema = z.object({ eventId: postgresId });
export type GetAdminNoteInput = z.output<typeof getAdminNoteSchema>;

export const setAdminNoteSchema = z.object({ eventId: postgresId, note: z.string().trim().max(2000) });
export type SetAdminNoteInput = z.output<typeof setAdminNoteSchema>;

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
  /** FR-PAGE-3: live values of the fields an owner proposed to change, and the proposed values. */
  logoPath: string | null;
  links: Record<string, string>;
  contactEmail: string | null;
  proposed: Record<string, unknown> | null;
  proposedAt: string | null;
};

/** FR-ADM-11: revert the single audit row's changed columns back to their "before" values. */
export const revertEventEditSchema = z.object({
  auditId: z.number().int().positive(),
  slug: z.string().trim().min(1).max(140).optional(),
});
export type RevertEventEditInput = z.output<typeof revertEventEditSchema>;

/** FR-ADM-12: reveal a submitter's login email. Each call is itself audited by the RPC. */
export const getSubmitterContactSchema = z.object({ eventId: postgresId });
export type GetSubmitterContactInput = z.output<typeof getSubmitterContactSchema>;

export type AuditLogRow = {
  id: number;
  at: string;
  actorHandle: string | null;
  action: string;
  targetTable: string;
  targetId: string | null;
  reason: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
};
