"use client";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { messages } from "@/lib/messages/en";
import { BellIcon } from "./bell-icon";
import { useUnreadCount } from "./unread-count-provider";

/**
 * FR-NOTIF-6: the header bell, next to the account menu. Signed-out visitors see neither; cached
 * public pages render identical HTML for every visitor (SEC-14) since this only renders once
 * useAuth() resolves client-side, same as AuthStatus.
 */
export function NotificationBell() {
  const { user } = useAuth();
  const unread = useUnreadCount();

  if (!user) return null;

  const label = unread && unread > 0 ? messages.notifications.bellAriaUnread(unread) : messages.notifications.bellAria;

  return (
    <Link href="/me/notifications" prefetch={false} aria-label={label} className="notif-bell">
      <BellIcon className="notif-bell-icon" />
      {unread && unread > 0 ? <span className="notif-bell-dot" aria-hidden="true" /> : null}
    </Link>
  );
}
