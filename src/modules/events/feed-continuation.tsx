"use client";

import { lazy, Suspense, useRef, useState, type MouseEvent } from "react";
import { messages } from "@/lib/messages/en";
import type { EventCardUrls } from "./feed-cards";
import type { EventCard } from "./queries";

const FeedCards = lazy(async () => ({ default: (await import("./feed-cards")).FeedCards }));
type FeedResponse = { events: EventCard[]; nextHref: string | null };

export function FeedContinuation({
  firstHref,
  previousStart,
  initialSlugs,
  grouped = true,
  urls,
}: {
  firstHref: string;
  previousStart: string;
  initialSlugs: string[];
  grouped?: boolean;
  urls: EventCardUrls;
}) {
  const [href, setHref] = useState<string | null>(firstHref);
  const [events, setEvents] = useState<EventCard[]>([]);
  const [focusSlug, setFocusSlug] = useState<string>();
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  const requestInProgress = useRef(false);
  const seenSlugs = useRef(new Set(initialSlugs));
  const labels = messages.home;

  async function loadMore(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!href || requestInProgress.current) return;

    requestInProgress.current = true;
    setPending(true);
    setStatus(labels.loading);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetch(`/api${href}`, { signal: controller.signal });
      if (!response.ok) throw new Error("Feed request failed");
      const page: FeedResponse = await response.json();
      const newEvents = page.events.filter(({ slug }) => {
        if (seenSlugs.current.has(slug)) return false;
        seenSlugs.current.add(slug);
        return true;
      });
      setEvents((previous) => [...previous, ...newEvents]);
      setFocusSlug(newEvents[0]?.slug);
      setHref(page.nextHref);
      setStatus(labels.loaded(newEvents.length));
    } catch {
      setStatus(labels.loadError);
    } finally {
      window.clearTimeout(timeout);
      requestInProgress.current = false;
      setPending(false);
    }
  }

  return (
    <>
      {events.length ? (
        <Suspense fallback={<p className="text-sm text-fg-muted">{labels.loading}</p>}>
          <FeedCards events={events} previousStart={previousStart} grouped={grouped} urls={urls} focusSlug={focusSlug} />
        </Suspense>
      ) : null}
      {href ? (
        <a href={href} onClick={loadMore} aria-disabled={pending || undefined} className="feed-load-more">
          {pending ? labels.loading : labels.loadMore}
        </a>
      ) : null}
      <p role="status" className={status === labels.loadError ? "text-sm text-fg-muted" : "sr-only"}>
        {status}
      </p>
    </>
  );
}
