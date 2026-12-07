import Link from "next/link";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { EventSearchForm } from "./event-search-form";
import { FeedCards } from "./feed-cards";
import { FeedContinuation } from "./feed-continuation";
import { feedHref, type FeedCursor, type FeedFilters } from "./feed-params";
import { getUpcomingFeed, listFeedSubtypes } from "./queries";
import { WeekendRail } from "./weekend-rail";

const labels = messages.home;
const chips = [
  { label: labels.online, filters: { mode: "online" } },
  { label: labels.thisWeek, filters: { date: "this-week" } },
  { label: labels.free, filters: { price: "free" } },
  { label: labels.colombo, filters: { city: "colombo" } },
  { label: labels.thisWeekend, filters: { date: "this-weekend" } },
  { label: labels.meetup, filters: { type: "meetups" } },
  { label: labels.hackathons, filters: { type: "hackathons" } },
  { label: labels.workshop, filters: { type: "workshops" } },
  { label: labels.conference, filters: { type: "conferences" } },
] satisfies { label: string; filters: FeedFilters }[];

export async function UpcomingFeed({
  filters = {},
  cursor,
  showWeekend = false,
}: {
  filters?: FeedFilters;
  cursor?: FeedCursor;
  showWeekend?: boolean;
}) {
  const { type, subtype } = filters;
  const [{ events, nextCursor }, subtypes] = await Promise.all([
    getUpcomingFeed(filters, cursor),
    type ? listFeedSubtypes(type) : [],
  ]);
  const currentHref = feedHref(filters);
  const env = publicEnv();
  const urls = { siteUrl: env.NEXT_PUBLIC_SITE_URL, storageUrl: env.NEXT_PUBLIC_SUPABASE_URL };
  const visibleChips = type && subtypes.length > 0
    ? [
        { label: labels.allFilters, filters: {} },
        { label: labels.allSubtypes, filters: { type } },
        ...subtypes.map(({ name, slug }) => ({ label: name, filters: { type, subtype: slug } })),
      ]
    : [{ label: labels.allEvents, filters: {} }, ...chips];

  return (
    <section id="upcoming" aria-labelledby="feed-heading" className="discovery discovery-feed wrap">
      <header className="feed-heading">
        <h2 id="feed-heading">{labels.upcoming}</h2>
        <span>{labels.timeZone}</span>
      </header>
      <EventSearchForm />
      <nav aria-label={labels.filters} className="feed-filters">
        {visibleChips.map((chip) => {
          const href = feedHref(chip.filters);
          const active = href === currentHref;
          const clearTo = type && subtype ? feedHref({ type }) : "/";
          const target = active ? clearTo : href;
          return (
            <Link
              key={href}
              href={target === "/" ? "/#upcoming" : target}
              prefetch={false}
              aria-current={active ? "true" : undefined}
              className="feed-filter"
            >
              {chip.label}
            </Link>
          );
        })}
      </nav>
      <div className={showWeekend ? "feed-layout feed-layout-with-rail" : "feed-layout"}>
        {events.length ? (
          <div className="feed-entries">
            <FeedCards events={events} urls={urls} />
            {nextCursor && (
              <FeedContinuation
                key={feedHref(filters, cursor)}
                firstHref={feedHref(filters, nextCursor)}
                previousStart={nextCursor.startsAt}
                initialSlugs={events.map((event) => event.slug)}
                urls={urls}
              />
            )}
          </div>
        ) : (
          <div className="card">
            <p className="text-fg-muted">{currentHref === "/" ? labels.empty : labels.emptyFiltered}</p>
            {currentHref !== "/" && (
              <Link href="/#upcoming" prefetch={false} className="mt-2 inline-flex min-h-11 items-center text-gold-200 hover:underline">
                {labels.clearFilters}
              </Link>
            )}
          </div>
        )}
        {showWeekend && <WeekendRail />}
      </div>
    </section>
  );
}
