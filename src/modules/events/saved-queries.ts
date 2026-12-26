import "server-only";
import { createUserClient } from "@/lib/supabase/server";
import { savedEvent, type RawSavedRow, type SavedEvent } from "./saved-events";

/** The Data API returns at most 100 rows, and nobody plans further than that. */
const UPCOMING_LIMIT = 100;
const PAST_LIMIT = 30;

const SAVED_SELECT =
  "kind, event:events!inner(id, slug, title, type, starts_at, ends_at, mode, venue_name, city, cover_path, cancelled_at, event_type:event_types(name), event_city:cities(name))";

export type SavedEvents = { upcoming: SavedEvent[]; past: SavedEvent[] };

/**
 * FR-RX-6: the caller's own Interested/Going events for /me/saved. User-scoped client, so call it
 * only from a dynamic route. `userId` must come from getClaims() (getCurrentUser), never from input.
 * RLS on reactions returns only the caller's rows (FR-RX-3); the filter states the same thing here.
 * Canceled events stay in the list, marked, because the person planned to be there.
 */
export async function listMySavedEvents(userId: string, now = new Date()): Promise<SavedEvents> {
  const supabase = await createUserClient();
  const nowIso = now.toISOString();
  const mine = () => supabase
    .from("reactions")
    .select(SAVED_SELECT)
    .eq("user_id", userId)
    .eq("event.status", "approved")
    .is("event.removed_at", null);
  const [upcoming, past] = await Promise.all([
    mine().gt("event.ends_at", nowIso).order("event(starts_at)").limit(UPCOMING_LIMIT),
    mine().lte("event.ends_at", nowIso).order("event(starts_at)", { ascending: false }).limit(PAST_LIMIT),
  ]);
  const error = upcoming.error ?? past.error;
  if (error) throw new Error(`listMySavedEvents failed: ${error.code ?? error.message}`);
  const map = (rows: unknown) => (rows as RawSavedRow[]).map(savedEvent);
  return { upcoming: map(upcoming.data ?? []), past: map(past.data ?? []) };
}
