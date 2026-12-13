import { z } from "zod";

export const adminTransferSchema = z.object({
  targetType: z.enum(["event", "page"]),
  /** Event slug or page handle, depending on targetType; resolved to an id server-side. */
  targetKey: z.string().trim().min(1).max(140),
  toHandle: z.string().trim().min(1).max(31),
  reason: z.string().trim().min(3).max(1000),
});
export type AdminTransferInput = z.infer<typeof adminTransferSchema>;

/** FR-PAGE-12: look up a page and its members by handle before reassigning an owner. */
export const adminFindPageSchema = z.object({
  handle: z.string().trim().min(1).max(60),
});
export type AdminFindPageInput = z.infer<typeof adminFindPageSchema>;

/** FR-PAGE-12: replace one named owner of a page. The RPC checks admin, ownership and the reason. */
export const adminReassignPageOwnerSchema = z.object({
  pageId: z.string().uuid(),
  fromUserId: z.string().uuid(),
  toHandle: z.string().trim().min(1).max(31),
  reason: z.string().trim().min(3).max(1000),
});
export type AdminReassignPageOwnerInput = z.infer<typeof adminReassignPageOwnerSchema>;
