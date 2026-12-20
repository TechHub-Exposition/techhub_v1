import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import {
  getNotifyRemindersPref,
  getUnreadCount,
  listNotifications,
  markShownRead,
  NOTIFICATION_FILTERS,
  NotificationsList,
  NotifyAboutCard,
  type NotificationFilter,
} from "@/modules/notifications";
import { getCurrentUser } from "@/modules/identity";
import { AccountNav } from "../account-nav";

export const metadata: Metadata = { title: messages.notificationsPage.title, robots: { index: false } };

type PageProps = { searchParams: Promise<{ filter?: string }> };

// FR-NOTIF-7. Reads the session, so it is dynamic and never cached (SEC-14).
export default async function NotificationsPage({ searchParams }: PageProps) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/me/notifications");

  const { filter: rawFilter } = await searchParams;
  const filter: NotificationFilter = (NOTIFICATION_FILTERS as readonly string[]).includes(rawFilter ?? "")
    ? (rawFilter as NotificationFilter)
    : "all";

  const [{ rows, nextCursor }, notifyReminders] = await Promise.all([
    listNotifications(filter),
    getNotifyRemindersPref(user.id),
  ]);

  // FR-NOTIF-7: opening the page marks the shown rows read - the rows passed to the client still
  // carry their original readAt, so this view shows what was actually new, but the next visit
  // (and the bell) won't. unreadCount is read only after marking: markShownRead only marks rows
  // in this filtered view, so a filter with other unread notifications elsewhere can still have a
  // nonzero count - but it must not count the ones this view just marked read, or "Mark all as
  // read" keeps showing (and overcounts the Unread pill) for rows that are already read.
  const shownUnreadIds = rows.filter((r) => !r.readAt).map((r) => r.id);
  await markShownRead(shownUnreadIds);
  const unreadCount = await getUnreadCount();

  return (
    <div className="submit-page submit-content flex flex-col gap-6">
      <AccountNav />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        {/* key={filter}: force a fresh mount (and fresh useState) on every filter change - the
            client component's own `rows` state would otherwise survive the navigation and keep
            showing the previous filter's rows. */}
        <NotificationsList key={filter} initialRows={rows} initialCursor={nextCursor} filter={filter} unreadCount={unreadCount} />
        <NotifyAboutCard notifyReminders={notifyReminders} />
      </div>
    </div>
  );
}
