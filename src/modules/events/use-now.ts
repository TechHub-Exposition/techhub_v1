"use client";

import { useSyncExternalStore } from "react";

const MINUTE = 60_000;

function everyMinute(onChange: () => void) {
  const timer = window.setInterval(onChange, MINUTE);
  return () => window.clearInterval(timer);
}

/**
 * The visitor's clock, to the minute. The first render uses `renderedAt`, the time the (possibly
 * cached) page was built, so it matches the server's HTML; it then moves to the real time.
 */
export function useNow(renderedAt: number): number {
  return useSyncExternalStore(everyMinute, () => Math.floor(Date.now() / MINUTE) * MINUTE, () => renderedAt);
}
