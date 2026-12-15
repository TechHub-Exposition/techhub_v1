/**
 * FR-RX-1, FR-RX-2: Interested/Going reactions. Pure: no server or client imports, so the Server
 * Actions and the reaction buttons share it.
 */
import { z } from "zod";
import { postgresId } from "@/lib/postgres-id";

export const REACTION_KINDS = ["interested", "going"] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

export const setReactionSchema = z.object({
  eventId: postgresId,
  kind: z.enum(REACTION_KINDS),
});
export type SetReactionInput = z.output<typeof setReactionSchema>;

export const clearReactionSchema = z.object({ eventId: postgresId });
export type ClearReactionInput = z.output<typeof clearReactionSchema>;

export const getMyReactionSchema = z.object({ eventId: postgresId });
export type GetMyReactionInput = z.output<typeof getMyReactionSchema>;
/** One call for a whole feed page instead of one per card (each Server Action is a Worker request). */
export const getMyReactionsSchema = z.object({ eventIds: z.array(postgresId).min(1).max(100) });
export type GetMyReactionsInput = z.output<typeof getMyReactionsSchema>;
