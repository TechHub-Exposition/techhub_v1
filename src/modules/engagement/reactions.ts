/**
 * FR-RX-1, FR-RX-2: Interested/Going reactions. Pure: no server or client imports, so the Server
 * Actions and the reaction buttons share it.
 */
import { z } from "zod";

export const REACTION_KINDS = ["interested", "going"] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

export const setReactionSchema = z.object({
  eventId: z.uuid(),
  kind: z.enum(REACTION_KINDS),
});
export type SetReactionInput = z.output<typeof setReactionSchema>;

export const clearReactionSchema = z.object({ eventId: z.uuid() });
export type ClearReactionInput = z.output<typeof clearReactionSchema>;

export const getMyReactionSchema = z.object({ eventId: z.uuid() });
export type GetMyReactionInput = z.output<typeof getMyReactionSchema>;
