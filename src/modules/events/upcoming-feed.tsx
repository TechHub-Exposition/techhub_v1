import Link from "next/link";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { FeedDisplay } from "./feed-display";
import { EmptyEvents } from "./empty-events";
import { FeedCards } from "./feed-cards";
import { FeedContinuation } from "./feed-continuation";
import { feedHref, type FeedCursor, type FeedFilters } from "./feed-params";
import { getSearchFeedCards, getUpcomingFeed } from "./queries";
import { loadEventSearchOptions, searchPublicEvents, type EventSearchOptions } from "./search-queries";
import { eventSearchHref, type EventSearch } from "./search-params";
import { WeekendRail } from "./weekend-rail";

const labels = messages.home;
const chips = [
  { label: labels.following, filters: { following: "1" } },
  { label: labels.forYou, filters: { foryou: "1" } },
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

/** Clearing the last filter stays on the full list instead of jumping to the home page. */
function listHref(filters: FeedFilters) {
  const href = feedHref(filters);
  return href === "/" ? "/feed" : href;
}

function quickFilters(filters: FeedFilters) {
  return chips.map((chip) => {
    const selected = Object.entries(chip.filters).every(([key, value]) => filters[key as keyof FeedFilters] === value);
    const next = { ...filters, ...chip.filters };
    if (selected) {
      for (const key of Object.keys(chip.filters)) delete next[key as keyof FeedFilters];
    }
    if ("type" in chip.filters) delete next.subtype;
    return { id: chip.label, label: chip.label, selected, href: listHref(next) };
  });
}

function searchFilters(search: EventSearch, options: EventSearchOptions | null) {
  const active = [];
  const names = {
    type: options?.types, subtype: options?.subtypes.filter((item) => item.type === search.type),
    topic: options?.topics, city: options?.cities, institution: options?.institutions,
  };
  for (const key of ["date", "mode", "price", "type", "subtype", "topic", "city", "institution", "past"] as const) {
    const value = search[key];
    if (!value) continue;
    const next = { ...search, after: undefined, afterId: undefined };
    delete next[key];
    if (key === "type") delete next.subtype;
    if (key === "date") {
      delete next.from;
      delete next.to;
    }
    let label: string = value;
    if (key === "mode" && search.mode) label = messages.search.modes[search.mode];
    else if (key === "date" && search.date) label = messages.search.dates[search.date];
    else if (key === "price") label = labels.free;
    else if (key === "past") label = messages.search.past;
    else if (key in names) label = names[key as keyof typeof names]?.find((item) => item.slug === value)?.name ?? value;
    active.push({ id: key, label, selected: true, href: eventSearchHref(next) });
  }
  return active;
}

export async function UpcomingFeed({
  filters = {},
  cursor,
  showWeekend = false,
  initialPage,
  search,
  invalidSearch = false,
}: {
  filters?: FeedFilters;
  cursor?: FeedCursor;
  showWeekend?: boolean;
  initialPage?: Awaited<ReturnType<typeof getUpcomingFeed>>;
  search?: EventSearch;
  invalidSearch?: boolean;
}) {
  const [feedPage, searchOptions] = await Promise.all([
    search || invalidSearch ? Promise.resolve(null) : initialPage ?? getUpcomingFeed(filters, cursor),
    loadEventSearchOptions(),
  ]);
  const searchResult = search ? await searchPublicEvents(search, searchOptions) : null;
  const heldSlugs = new Set(searchResult?.held);
  const searchCards = searchResult
    ? await getSearchFeedCards([...searchResult.events.map((event) => event.slug), ...heldSlugs])
    : [];
  const held = searchCards.filter((event) => heldSlugs.has(event.slug));
  const events = search ? searchCards.filter((event) => !heldSlugs.has(event.slug)) : feedPage?.events ?? [];
  const nextCursor = feedPage?.nextCursor;
  const emptyReason = feedPage?.emptyReason;
  const currentHref = listHref(filters);
  const env = publicEnv();
  const urls = { storageUrl: env.NEXT_PUBLIC_SUPABASE_URL };
  const visibleChips = search ? searchFilters(search, searchOptions) : quickFilters(filters).sort((a, b) => Number(b.selected) - Number(a.selected));

  return (
    <section id="upcoming" aria-labelledby="feed-heading" className="discovery discovery-feed wrap">
      <header className="feed-heading">
        <h1 id="feed-heading">{search ? messages.search.heading : labels.upcoming}</h1>
        {events.length > 0 && <span>{labels.shownEvents(events.length, Boolean(nextCursor || searchResult?.next))}</span>}
      </header>
      <FeedDisplay options={searchOptions} search={search} filters={filters}>
      {visibleChips.length > 0 && <nav aria-label={labels.filters} className="feed-filters">
        <Link href={search ? eventSearchHref({ q: search.q }) : "/feed"} className="feed-filter" prefetch={false}>
          {search ? messages.search.clear : labels.allEvents}
        </Link>
        {visibleChips.map((chip) => (
          <Link key={chip.id} href={chip.href} scroll={false} prefetch={false}
            aria-current={chip.selected ? "true" : undefined} className="feed-filter">
            {chip.label}{chip.selected && <span aria-hidden="true">×</span>}
          </Link>
        ))}
      </nav>}
      {searchResult?.landing && <Link href={searchResult.landing} prefetch={false} className="font-medium text-gold-200 underline">{messages.search.landing}</Link>}
      <div className={showWeekend ? "feed-layout feed-layout-with-rail" : "feed-layout"} role="region" aria-label={messages.search.results}>
        {events.length ? (
          <div className="feed-entries">
            <FeedCards events={events} urls={urls} grouped={false} />
            {nextCursor && (
              <FeedContinuation
                key={feedHref(filters, cursor)}
                firstHref={feedHref(filters, nextCursor)}
                previousStart={nextCursor.startsAt}
                grouped={false}
                initialSlugs={events.map((event) => event.slug)}
                urls={urls}
              />
            )}
            {search && searchResult?.next && <Link href={`${eventSearchHref({ ...search, ...searchResult.next })}#upcoming`} className="feed-load-more">{messages.search.next}</Link>}
          </div>
        ) : (
          invalidSearch ? <p role="status">{messages.search.invalid}</p> : emptyReason === "signed_out" ? (
            <div className="event-empty-state" role="status">
              <p>{filters.foryou ? labels.forYouSignIn : labels.followingSignIn}</p>
              <Link href={`/login?next=${encodeURIComponent(currentHref)}`} prefetch={false}>
                {messages.auth.signIn}
              </Link>
            </div>
          ) : emptyReason === "no_interests" ? (
            <div className="event-empty-state" role="status">
              <p>{labels.forYouEmpty}</p>
              <Link href="/me#interests" prefetch={false}>{labels.chooseInterests}</Link>
            </div>
          ) : emptyReason === "no_follows" ? (
            <div className="event-empty-state" role="status">
              <p>{labels.followingEmpty}</p>
              <Link href="/pages" prefetch={false}>{labels.browsePages}</Link>
            </div>
          ) : search && !searchResult ? <p role="status">{messages.search.unavailable}</p> : held.length > 0 ? <p role="status" className="feed-only-held">{messages.search.onlyHeld}</p> : <EmptyEvents filtered={Boolean(search) || currentHref !== "/feed"} href={search ? "/search" : "/feed"} pastHref={search?.date && !search.past ? eventSearchHref({ ...search, past: "1", after: undefined, afterId: undefined }) : undefined} />
        )}
        {held.length > 0 && (
          <section id="recently-held" className="feed-held" aria-labelledby="feed-held-heading">
            <header className="home-recent-heading">
              <h2 id="feed-held-heading">{labels.recentlyHeld}</h2>
              <p>{messages.search.recentlyHeldIntro}</p>
            </header>
            <div className="feed-entries"><FeedCards events={held} urls={urls} grouped={false} /></div>
          </section>
        )}
        {showWeekend && <WeekendRail />}
      </div>
      </FeedDisplay>
    </section>
  );
}
