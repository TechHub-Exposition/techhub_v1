"use client";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { createBrowserSupabase } from "@/lib/supabase/browser";

const MIN_REFRESH_MS = 60_000;
const NOTIFICATIONS_PATH = "/me/notifications";

const UnreadCountContext = createContext<number | null>(null);

/**
 * FR-NOTIF-6: one shared fetch for the bell, the rail item and the tab item, which all mount at
 * once (CSS only hides the rail or the tab bar per viewport; React still renders both) - without
 * this, each would call notification_unread_count() on its own and the "at most once a minute"
 * budget would really mean once per mounted instance.
 *
 * Fetched directly from Supabase (no Server Action, no Worker route): once `enabled` turns true
 * (sign-in known), and again on visibilitychange to visible, at most once a minute. No
 * setInterval, no Realtime channel - Supabase Free's 200 connections aren't worth spending on a
 * count that changes a few times a day.
 *
 * Clears optimistically the moment the user is on /me/notifications (that page marks the shown
 * rows read itself, #205), then refetches once they navigate away to pick up the confirmed count.
 */
export function UnreadCountProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const enabled = Boolean(user);
  const [fetchedCount, setFetchedCount] = useState<number | null>(null);
  const lastFetchRef = useRef(0);
  const pathname = usePathname();
  const wasOnNotificationsRef = useRef(false);
  const onNotificationsPage = pathname === NOTIFICATIONS_PATH;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    function refresh() {
      lastFetchRef.current = Date.now();
      createBrowserSupabase()
        .rpc("notification_unread_count")
        .then(({ data, error }) => {
          if (!cancelled && !error && typeof data === "number") setFetchedCount(data);
        });
    }
    refresh();
    function onVisible() {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastFetchRef.current < MIN_REFRESH_MS) return;
      refresh();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled]);

  // Refetch once after leaving /me/notifications, to replace the optimistic 0 below with the
  // confirmed count (mark_notifications_read has run server-side by then).
  useEffect(() => {
    if (!enabled) return;
    if (onNotificationsPage) {
      wasOnNotificationsRef.current = true;
      return;
    }
    if (!wasOnNotificationsRef.current) return;
    wasOnNotificationsRef.current = false;
    lastFetchRef.current = Date.now();
    let cancelled = false;
    createBrowserSupabase()
      .rpc("notification_unread_count")
      .then(({ data, error }) => {
        if (!cancelled && !error && typeof data === "number") setFetchedCount(data);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, onNotificationsPage]);

  const value = !enabled ? null : onNotificationsPage ? 0 : fetchedCount;
  return <UnreadCountContext.Provider value={value}>{children}</UnreadCountContext.Provider>;
}

export function useUnreadCount(): number | null {
  return useContext(UnreadCountContext);
}
