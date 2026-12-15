import { z } from "zod";
import { postgresId } from "@/lib/postgres-id";

export const TRANSFER_TARGET_TYPES = ["event", "page"] as const;
export type TransferTargetType = (typeof TRANSFER_TARGET_TYPES)[number];

export const startTransferSchema = z.object({
  targetType: z.enum(TRANSFER_TARGET_TYPES),
  targetId: postgresId,
  toHandle: z.string().trim().min(1).max(31),
});
export type StartTransferInput = z.input<typeof startTransferSchema>;

export const cancelTransferSchema = z.object({ transferId: z.uuid() });
export type CancelTransferInput = z.input<typeof cancelTransferSchema>;

export const respondTransferSchema = z.object({ transferId: z.uuid(), accept: z.boolean() });
export type RespondTransferInput = z.input<typeof respondTransferSchema>;

/* ------------------------------------------------------------------ */
/*  Shared ActionResult type (mirrors src/modules/events/schemas.ts)  */
/* ------------------------------------------------------------------ */

export type ActionResult<T = void> =
  | (T extends void ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string; field?: string };
