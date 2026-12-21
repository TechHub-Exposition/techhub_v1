"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { messages } from "@/lib/messages/en";
import { BellIcon } from "./bell-icon";
import { useUnreadCount } from "./unread-count-provider";

/**
 * FR-NOTIF-6: the "Notifications" item for the tablet/desktop left rail, with the unread count pill
 * (9+ above 9, hidden at 0), highlighted on /me/notifications. Not in the phone tab bar: that bar
 * is a 5-column grid (UI spec: five tabs at most), and phones already show the header bell.
 */
export function NotificationsNavItem() {
  const { user } = useAuth();
  const unread = useUnreadCount();
  const pathname = usePathname();

  if (!user) return null;

  const current = pathname === "/me/notifications" ? "page" : undefined;
  const pill = unread && unread > 0 ? (unread > 9 ? "9+" : String(unread)) : null;

  return (
    <Link className="app-rail-link" href="/me/notifications" prefetch={false} aria-current={current} title={messages.notifications.navLabel}>
      <span className="app-rail-icon-wrap">
        <BellIcon />
        {pill ? <span className="app-rail-pill" aria-hidden="true">{pill}</span> : null}
      </span>
      <span className="app-rail-label">{messages.notifications.navLabel}</span>
    </Link>
  );
}
