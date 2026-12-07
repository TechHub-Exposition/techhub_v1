import type { Metadata } from "next";
import Link from "next/link";
import { messages } from "@/lib/messages/en";
import { eventPath, EventSearchForm, eventSearchHref, formatEventDate, parseEventSearch, searchPublicEvents } from "@/modules/events";

const labels = messages.search;

export const metadata: Metadata = { title: labels.heading, robots: { index: false, follow: true } };

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const parsed = parseEventSearch(await searchParams);
  const search = parsed.data;
  const hasSearch = Boolean(search?.q || search?.past || search?.host);
  const result = search && hasSearch ? await searchPublicEvents(search) : null;

  return (
    <section className="wrap discovery-results" aria-labelledby="search-heading">
      <h1 id="search-heading" className="text-3xl font-bold text-fg">{labels.heading}</h1>
      <EventSearchForm query={search?.q} past={Boolean(search?.past)} host={search?.host} showPast />
      {!parsed.success && <p role="status">{labels.invalid}</p>}
      {parsed.success && !hasSearch && <p className="text-fg-muted">{labels.start}</p>}
      {hasSearch && !result && <p role="status">{labels.unavailable}</p>}
      {result?.events.length === 0 && <p role="status">{labels.empty}</p>}
      {result && result.events.length > 0 && (
        <ul className="discovery-event-list">
          {result.events.map((event) => (
            <li key={event.id}>
              <Link href={eventPath(event.slug)} prefetch={false}>{event.title}</Link>
              <time dateTime={event.starts_at}>{formatEventDate(event.starts_at)}</time>
              {event.ended && <span>{labels.ended}</span>}
            </li>
          ))}
        </ul>
      )}
      {search && (
        <div className="flex flex-wrap gap-3">
          {search.after && <Link href={eventSearchHref({ q: search.q, past: search.past, host: search.host })} prefetch={false} className="feed-load-more">{labels.back}</Link>}
          {result?.next && <Link href={eventSearchHref({ ...search, ...result.next })} prefetch={false} className="feed-load-more">{labels.next}</Link>}
        </div>
      )}
    </section>
  );
}
