"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { messages } from "@/lib/messages/en";
import { BellIcon } from "./bell-icon";
import { useUnreadCount } from "./unread-count-provider";

/**
 * FR-NOTIF-6: the "Notifications" item for the desktop left rail and the phone tab bar, with the
 * unread count pill (9+ above 9, hidden at 0), highlighted on /me/notifications.
 */
export function NotificationsNavItem({ variant = "rail" }: { variant?: "rail" | "tab" }) {
  const { user } = useAuth();
  const unread = useUnreadCount();
  const pathname = usePathname();

  if (!user) return null;

  const current = pathname === "/me/notifications" ? "page" : undefined;
  const pill = unread && unread > 0 ? (unread > 9 ? "9+" : String(unread)) : null;

  if (variant === "tab") {
    return (
      <Link href="/me/notifications" prefetch={false} aria-current={current}>
        <span className="app-tab-icon-wrap">
          <BellIcon />
          {pill ? <span className="app-tab-pill" aria-hidden="true">{pill}</span> : null}
        </span>
        <span>{messages.notifications.navLabel}</span>
      </Link>
    );
  }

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
