import { messages } from "@/lib/messages/en";

export function EventSearchForm({ query = "", past = false, showPast = false, host }: {
  query?: string;
  past?: boolean;
  showPast?: boolean;
  host?: string;
}) {
  const labels = messages.search;
  return (
    <form action="/search" method="get" role="search" className="discovery-search">
      {host && <input type="hidden" name="host" value={host} />}
      <div className="discovery-search-row">
        <label className="sr-only" htmlFor="event-search-query">{labels.label}</label>
        <input id="event-search-query" name="q" type="search" defaultValue={query} maxLength={200}
          placeholder={labels.placeholder} className="input min-w-0" />
        <button type="submit" className="feed-load-more">{labels.submit}</button>
      </div>
      {showPast && (
        <label className="discovery-past-toggle">
          <input type="checkbox" name="past" value="1" defaultChecked={past} className="accent-gold-200" />
          {labels.past}
          <span className="text-fg-muted">{labels.pastHint}</span>
        </label>
      )}
    </form>
  );
}
