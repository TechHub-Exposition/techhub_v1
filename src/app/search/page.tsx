import type { Metadata } from "next";
import Link from "next/link";
import { messages } from "@/lib/messages/en";
import {
  EventSearchForm, eventPath, eventSearchHref, formatEventDate, loadEventSearchOptions,
  parseEventSearch, recoverSearchFields, searchPublicEvents,
} from "@/modules/events";

const labels = messages.search;

export const metadata: Metadata = { title: labels.heading, robots: { index: false, follow: true } };

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const params = await searchParams;
  const parsed = parseEventSearch(params);
  const options = await loadEventSearchOptions();
  const search = parsed.data;
  const result = search ? await searchPublicEvents(search, options) : null;

  return (
    <section className="flex flex-col gap-6" aria-labelledby="search-heading">
      <h1 id="search-heading" className="text-3xl font-bold text-fg sm:text-4xl">{labels.heading}</h1>
      <EventSearchForm key={JSON.stringify(params)} search={search ?? recoverSearchFields(params)} options={options} />
      {!parsed.success && <p role="status" className="text-fg-muted">{labels.invalid}</p>}
      {!options && <p role="status" className="text-fg-muted">{labels.filtersUnavailable}</p>}
      {parsed.success && !result && <p role="status" className="text-fg-muted">{labels.unavailable}</p>}
      {result?.landing && (
        <Link href={result.landing} prefetch={false} className="self-start font-medium text-gold-200 underline">{labels.landing}</Link>
      )}
      {result?.events.length === 0 && <p role="status" className="text-fg-muted">{labels.empty}</p>}
      {result && result.events.length > 0 && (
        <section aria-labelledby="search-results">
          <h2 id="search-results" className="text-xl font-semibold">{labels.results}</h2>
          <ul className="mt-2 divide-y divide-line">
            {result.events.map((event) => (
              <li key={event.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <Link href={eventPath(event.slug)} prefetch={false} className="min-w-0 wrap-break-word font-medium hover:text-gold-200">
                  {event.title}
                </Link>
                <span className="text-sm text-fg-muted sm:text-right">
                  <time dateTime={event.starts_at}>{formatEventDate(event.starts_at)}</time>
                  {event.ended && <span className="ml-2">{labels.ended}</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {search && (search.after || result?.next) && (
        <nav aria-label={labels.pagination} className="flex flex-wrap gap-3">
          {search.after && <Link href={eventSearchHref({ ...search, after: undefined, afterId: undefined })}
            prefetch={false} className="btn-secondary">{labels.first}</Link>}
          {result?.next && <Link href={eventSearchHref({ ...search, ...result.next })}
            prefetch={false} className="btn-secondary">{labels.next}</Link>}
        </nav>
      )}
    </section>
  );
}
