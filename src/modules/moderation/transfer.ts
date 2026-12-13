import { z } from "zod";

export const adminTransferSchema = z.object({
  targetType: z.enum(["event", "page"]),
  /** Event slug or page handle, depending on targetType; resolved to an id server-side. */
  targetKey: z.string().trim().min(1).max(140),
  toHandle: z.string().trim().min(1).max(31),
  reason: z.string().trim().min(3).max(1000),
});
export type AdminTransferInput = z.infer<typeof adminTransferSchema>;
