import { messages } from "@/lib/messages/en";

/** Keyword box above the feed. Submits to /search, where the full filter form lives (FR-DISC-4). */
export function FeedSearchBox() {
  return (
    <form action="/search" method="get" role="search" className="discovery-search">
      <div className="discovery-search-row">
        <label className="sr-only" htmlFor="feed-search-query">{messages.search.heading}</label>
        <input id="feed-search-query" name="q" type="search" maxLength={200}
          placeholder={messages.search.placeholder} className="input min-w-0" />
        <button type="submit" className="feed-load-more">{messages.home.search}</button>
      </div>
    </form>
  );
}
