import Link from "next/link";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { FeedDisplay } from "./feed-display";
import { EmptyEvents } from "./empty-events";
import { FeedCards } from "./feed-cards";
import { FeedContinuation } from "./feed-continuation";
import { feedHref, type FeedCursor, type FeedFilters } from "./feed-params";
import { getSearchFeedCards, getUpcomingFeed, listFeedSubtypes } from "./queries";
import { loadEventSearchOptions, searchPublicEvents } from "./search-queries";
import { eventSearchHref, type EventSearch } from "./search-params";
import { WeekendRail } from "./weekend-rail";

const labels = messages.home;
const chips = [
  { label: labels.following, filters: { following: "1" } },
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
  const { type, subtype } = filters;
  const [feedPage, subtypes, searchOptions] = await Promise.all([
    search || invalidSearch ? Promise.resolve(null) : initialPage ?? getUpcomingFeed(filters, cursor),
    type ? listFeedSubtypes(type) : [],
    loadEventSearchOptions(),
  ]);
  const searchResult = search ? await searchPublicEvents(search, searchOptions) : null;
  const events = search ? await getSearchFeedCards(searchResult?.events.map((event) => event.slug) ?? []) : feedPage?.events ?? [];
  const nextCursor = feedPage?.nextCursor;
  const followingState = feedPage?.followingState;
  const currentHref = feedHref(filters);
  const env = publicEnv();
  const urls = { storageUrl: env.NEXT_PUBLIC_SUPABASE_URL };
  const visibleChips: { label: string; filters: FeedFilters }[] = type && subtypes.length > 0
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
      </header>
      <FeedDisplay key={search ? eventSearchHref(search) : currentHref} options={searchOptions} search={search}>
      <nav aria-label={labels.filters} className="feed-filters">
        {visibleChips.map((chip) => {
          const href = feedHref(chip.filters);
          const active = href === currentHref || Boolean(subtype && chip.filters.type === type && Object.keys(chip.filters).length === 1);
          const clearTo = type && subtype ? feedHref({ type }) : "/";
          const target = active ? clearTo : href;
          return (
            <Link
              key={href}
              href={target} scroll={false}
              prefetch={false}
              aria-current={active ? "true" : undefined}
              className="feed-filter"
            >
              {chip.label}
            </Link>
          );
        })}
      </nav>
      {type && subtypes.length > 0 && (
        <nav aria-label={labels.allSubtypes} className="feed-filters">
          {[{ label: labels.allSubtypes, filters: { type } }, ...subtypes.map(({ name, slug }) => ({ label: name, filters: { type, subtype: slug } }))].map((chip) => {
            const href = feedHref(chip.filters);
            return <Link key={href} href={href} scroll={false} prefetch={false} aria-current={href === currentHref ? "true" : undefined} className="feed-filter">{chip.label}</Link>;
          })}
        </nav>
      )}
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
          invalidSearch ? <p role="status">{messages.search.invalid}</p> : followingState === "signed_out" ? (
            <div className="event-empty-state" role="status">
              <p>{labels.followingSignIn}</p>
              <Link href={`/login?next=${encodeURIComponent("/feed?following=1")}`} prefetch={false}>
                {messages.auth.signIn}
              </Link>
            </div>
          ) : followingState === "empty" ? (
            <div className="event-empty-state" role="status">
              <p>{labels.followingEmpty}</p>
              <Link href="/pages" prefetch={false}>{labels.browsePages}</Link>
            </div>
          ) : search && !searchResult ? <p role="status">{messages.search.unavailable}</p> : <EmptyEvents filtered={Boolean(search) || currentHref !== "/"} href="/#upcoming" />
        )}
        {showWeekend && <WeekendRail />}
      </div>
      </FeedDisplay>
    </section>
  );
}
