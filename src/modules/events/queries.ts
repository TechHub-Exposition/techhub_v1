import "server-only";

export type EventCard = { slug: string; title: string; startsAt: string };

/**
 * Placeholder until the schema lands. Cached public pages will read through
 * createPublicClient() (cookie-less) so their output is the same for every visitor.
 */
export async function listUpcomingEvents(): Promise<EventCard[]> {
  return [];
}
