import { messages } from "@/lib/messages/en";
import { feedHref, sriLankaWeekEnd } from "./feed-params";
import { landingPath } from "./landing";
import type { EventCard } from "./queries";

const ROW_SIZE = 12;
const L = messages.home;

type Row = { id: string; title: string; intro: string; href: string; events: EventCard[] };

/** Events that start from now until the end of this Sri Lanka week (the same window as the "This week" chip). */
export function thisWeekEvents(events: EventCard[], now = new Date()): EventCard[] {
  const weekEnd = Date.parse(sriLankaWeekEnd(now));
  return events.filter((event) => {
    const start = Date.parse(event.startsAt);
    return start >= now.getTime() && start < weekEnd;
  });
}

/** "This week" first (time matters most for events), then one row per type, busiest first. */
export function buildHomeRows(events: EventCard[], now = new Date()): Row[] {
  // Same window as the "This week" chip and /feed?date=this-week: through Sunday, Sri Lanka time.
  const thisWeek = thisWeekEvents(events, now);
  const byType = new Map<string, EventCard[]>();
  for (const event of events) byType.set(event.type, [...(byType.get(event.type) ?? []), event]);
  const typeRows = [...byType.entries()]
    .sort(([, a], [, b]) => b.length - a.length)
    .map(([type, list]): Row => ({
      id: `type-${type}`,
      title: list[0]?.typeName ?? type,
      intro: L.typeRowIntro(list.length),
      href: landingPath({ type }),
      events: list,
    }));
  const rows: Row[] = thisWeek.length
    ? [{ id: "this-week", title: L.thisWeekRow, intro: L.thisWeekRowIntro, href: feedHref({ date: "this-week" }), events: thisWeek }, ...typeRows]
    : typeRows;
  return rows.map((row) => ({ ...row, events: row.events.slice(0, ROW_SIZE) }));
}

/** How far back every "Recently held" section looks. */
export const RECENTLY_HELD_DAYS = 365;

/** FR-DISC-8a: below this many upcoming events, `/` also shows recently held ones. */
export const RECENTLY_HELD_BELOW = 6;

export function showRecentlyHeld(upcomingCount: number): boolean {
  return upcomingCount < RECENTLY_HELD_BELOW;
}
