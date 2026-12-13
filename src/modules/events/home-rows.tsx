import Link from "next/link";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { EmptyEvents } from "./empty-events";
import { EventCardView } from "./feed-cards";
import { feedHref, sriLankaWeekEnd } from "./feed-params";
import { landingPath } from "./landing";
import { getHomeRowEvents, type EventCard } from "./queries";

const ROW_SIZE = 12;
const L = messages.home;

type Row = { id: string; title: string; intro: string; href: string; events: EventCard[] };

/** "This week" first (time matters most for events), then one row per type, busiest first. */
export function buildHomeRows(events: EventCard[], now = new Date()): Row[] {
  // Same window as the "This week" chip and /feed?date=this-week: through Sunday, Sri Lanka time.
  const weekEnd = Date.parse(sriLankaWeekEnd(now));
  const thisWeek = events.filter((event) => Date.parse(event.startsAt) < weekEnd);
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

/** Home feed (UI spec §1, adapted): horizontal rows of cards per category, each with "View all". */
export async function HomeEventRows() {
  const events = await getHomeRowEvents();
  const urls = { storageUrl: publicEnv().NEXT_PUBLIC_SUPABASE_URL };
  const rows = buildHomeRows(events);
  return (
    <section id="upcoming" className="home-rows" aria-labelledby="home-rows-heading">
      <h2 id="home-rows-heading" className="sr-only">{L.rowsHeading}</h2>
      {rows.length === 0 ? <EmptyEvents filtered={false} href="/" /> : rows.map((row) => (
        <section key={row.id} className="event-row" aria-labelledby={`${row.id}-heading`}>
          <header className="event-row-header">
            <div>
              <h3 id={`${row.id}-heading`}>{row.title}</h3>
              <p>{row.intro}</p>
            </div>
            <Link href={row.href} prefetch={false} className="event-row-all" aria-label={L.viewAllLabel(row.title)}>{L.viewAll} <span aria-hidden="true">→</span></Link>
          </header>
          <div className="event-row-track">
            {row.events.map((event) => <EventCardView key={event.slug} event={event} urls={urls} />)}
          </div>
        </section>
      ))}
      {rows.length > 0 && <Link href="/search" prefetch={false} className="home-rows-all">{L.allUpcoming}</Link>}
    </section>
  );
}
