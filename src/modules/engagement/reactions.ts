/**
 * FR-RX-1, FR-RX-2: Interested/Going reactions. Pure: no server or client imports, so the Server
 * Actions and the reaction buttons share it.
 */
import { z } from "zod";

export const REACTION_KINDS = ["interested", "going"] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

// PostgreSQL accepts UUIDs with any variant bits, including Techhub's seeded c000 IDs.
// Validate the canonical hexadecimal form without requiring an RFC variant.
const eventIdSchema = z.guid();

export const setReactionSchema = z.object({
  eventId: eventIdSchema,
  kind: z.enum(REACTION_KINDS),
});
export type SetReactionInput = z.output<typeof setReactionSchema>;

export const clearReactionSchema = z.object({ eventId: eventIdSchema });
export type ClearReactionInput = z.output<typeof clearReactionSchema>;

export const getMyReactionSchema = z.object({ eventId: eventIdSchema });
export type GetMyReactionInput = z.output<typeof getMyReactionSchema>;
/** One call for a whole feed page instead of one per card (each Server Action is a Worker request). */
export const getMyReactionsSchema = z.object({ eventIds: z.array(eventIdSchema).min(1).max(100) });
export type GetMyReactionsInput = z.output<typeof getMyReactionsSchema>;
