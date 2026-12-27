"use client";
import Link from "next/link";
import type { MouseEvent } from "react";
import { messages } from "@/lib/messages/en";
import { backTarget } from "./back-target";

/** The parts of the Navigation API used here; Firefox and Safari only have it in recent versions. */
type NavigationApi = {
  entries(): { url: string | null; key: string }[];
  currentEntry: { index: number } | null;
  traverseTo(key: string): unknown;
};

/** Without the Navigation API: true when this page was opened by a link on our site, not by a full page load. */
function openedInApp(): boolean {
  const [load] = performance.getEntriesByType("navigation");
  return Boolean(load) && new URL(load.name).pathname !== window.location.pathname;
}

/**
 * Back to the page the visitor came from, at the same scroll position. It is a plain link to the home
 * feed for someone who opened the event directly (a shared link, a search result) and without JavaScript.
 */
export function EventBackLink() {
  function goBack(click: MouseEvent<HTMLAnchorElement>) {
    if (click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return;
    const { navigation } = window as unknown as { navigation?: NavigationApi };
    if (navigation?.currentEntry) {
      const key = backTarget(navigation.entries(), navigation.currentEntry.index);
      if (!key) return;
      click.preventDefault();
      navigation.traverseTo(key);
    } else if (openedInApp()) {
      click.preventDefault();
      window.history.back();
    }
  }
  return (
    <Link href="/" prefetch={false} className="event-back" onClick={goBack}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
      {messages.eventDetail.back}
    </Link>
  );
}
