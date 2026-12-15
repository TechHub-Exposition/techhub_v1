"use client";

import { readFeedReturn } from "./feed-return";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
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
  const [pages, setPages] = useState(0);
  const request = useRef<AbortController | null>(null);
  const seenSlugs = useRef(new Set(initialSlugs));
  const labels = messages.home;

  const loadPage = useCallback(async (restoring: boolean) => {
    if (!href || request.current) return;
    setPending(true);
    setStatus(labels.loading);
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetch(`/api${href}`, { signal: controller.signal });
      if (!response.ok) throw new Error("Feed request failed");
      const page: FeedResponse = await response.json();
      if (request.current !== controller) return;
      const newEvents = page.events.filter(({ slug }) => {
        if (seenSlugs.current.has(slug)) return false;
        seenSlugs.current.add(slug);
        return true;
      });
      setEvents((previous) => [...previous, ...newEvents]);
      setPages(n => n + 1);
      setFocusSlug(restoring ? undefined : newEvents[0]?.slug);
      setHref(page.nextHref);
      setStatus(labels.loaded(newEvents.length));
    } catch {
      if (request.current === controller) setStatus(labels.loadError);
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        setPending(false);
      }
    }
  }, [href, labels]);

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, []);

  useEffect(() => {
    const saved = readFeedReturn(history.state, location.href);
    if (!saved || pages >= saved.pages || !href || seenSlugs.current.has(saved.slug)) return;
    const timer = window.setTimeout(() => void loadPage(true), 0);
    return () => window.clearTimeout(timer);
  }, [href, pages, loadPage]);

  function loadMore(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void loadPage(false);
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
      <p role="status" data-loaded-pages={pages} className={status === labels.loadError ? "text-sm text-fg-muted" : "sr-only"}>
        {status}
      </p>
    </>
  );
}
