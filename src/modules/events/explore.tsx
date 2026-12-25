import Link from "next/link";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { EmptyEvents } from "./empty-events";
import { EventCardView } from "./feed-cards";
import { feedHref } from "./feed-params";
import { buildHomeRows } from "./home-rows";
import { landingPath } from "./landing";
import { getHomeRowEvents, getRecentlyHeldCards } from "./queries";

const L = messages.explore;
/** One row of cards per section on desktop (4 columns at full width); "See more" opens the rest. */
const SECTION_SIZE = 4;
/** Recently held events under the upcoming categories (FR-DISC-8b): two rows on desktop. */
const HELD_SIZE = 8;

/**
 * /explore (mockup "Explore"): quick filters, category chips with counts, then one section per
 * category with its first cards in a grid and a "See more" link to the category's landing page.
 * Recently held events come last, in their own section, each marked "Held".
 * Public and ISR-cached: no cookies, public client only (AGENTS.md rule 7).
 */
export async function ExploreSections() {
  const [events, held] = await Promise.all([getHomeRowEvents(), getRecentlyHeldCards(HELD_SIZE)]);
  const urls = { storageUrl: publicEnv().NEXT_PUBLIC_SUPABASE_URL };
  const rows = buildHomeRows(events);
  const counts = new Map<string, { name: string; count: number }>();
  for (const event of events) {
    const entry = counts.get(event.type) ?? { name: event.typeName ?? event.type, count: 0 };
    counts.set(event.type, { ...entry, count: entry.count + 1 });
  }
  const quick = [
    { label: L.thisWeek, href: feedHref({ date: "this-week" }) },
    { label: L.thisWeekend, href: feedHref({ date: "this-weekend" }) },
    { label: L.free, href: feedHref({ price: "free" }) },
    { label: L.online, href: feedHref({ mode: "online" }) },
    // Pages left the phone tab bar for Calendar; keep it one tap from Explore.
    { label: messages.nav.pages, href: "/pages" },
    ...(held.length > 0 ? [{ label: messages.home.recentlyHeld, href: "#recently-held" }] : []),
  ];

  return (
    <div className="explore">
      <header className="explore-head">
        <div>
          <h1>{L.heading}</h1>
          <p>{L.intro}</p>
        </div>
        <nav className="explore-chips" aria-label={L.quickFilters}>
          {quick.map((item) => <Link key={item.label} href={item.href} prefetch={false} className="explore-chip">{item.label}</Link>)}
        </nav>
      </header>
      <nav className="explore-chips explore-categories" aria-label={L.categories}>
        <span className="explore-chip" aria-current="page">{L.allCategories} <span className="explore-chip-count">{events.length}</span></span>
        {[...counts.entries()].sort(([, a], [, b]) => b.count - a.count).map(([type, { name, count }]) => (
          <Link key={type} href={landingPath({ type })} prefetch={false} className="explore-chip">{name} <span className="explore-chip-count">{count}</span></Link>
        ))}
      </nav>
      {rows.length === 0 ? <EmptyEvents filtered={false} href="/" /> : rows.map((row) => (
        <section key={row.id} className="explore-section" aria-labelledby={`explore-${row.id}`}>
          <header className="event-row-header">
            <div>
              <h2 id={`explore-${row.id}`}>{row.title}</h2>
              <p>{row.intro}</p>
            </div>
            <Link href={row.href} prefetch={false} className="event-row-all" aria-label={L.seeMoreLabel(row.title)}>{L.seeMore} <span aria-hidden="true">→</span></Link>
          </header>
          <div className="explore-grid">
            {row.events.slice(0, SECTION_SIZE).map((event) => <EventCardView key={event.slug} event={event} urls={urls} />)}
          </div>
        </section>
      ))}
      {held.length > 0 && (
        <section id="recently-held" className="explore-section explore-held" aria-labelledby="explore-held-heading">
          <header className="event-row-header">
            <div>
              <h2 id="explore-held-heading">{messages.home.recentlyHeld}</h2>
              <p>{L.recentlyHeldIntro}</p>
            </div>
            <Link href="/calendar" prefetch={false} className="event-row-all" aria-label={messages.home.recentlyHeldMore}>{L.seeMore} <span aria-hidden="true">→</span></Link>
          </header>
          <div className="explore-grid">
            {held.map((event) => <EventCardView key={event.slug} event={event} urls={urls} />)}
          </div>
        </section>
      )}
    </div>
  );
}
