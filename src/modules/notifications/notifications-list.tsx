"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { formatRelativeTime, formatSltDateKey } from "@/lib/format-slt";
import { messages } from "@/lib/messages/en";
import {
  clearAllNotificationsAction,
  deleteNotificationAction,
  loadMoreNotificationsAction,
  markNotificationsReadAction,
} from "./actions";
import {
  isTargetGone,
  notificationActionLabel,
  notificationIconGroup,
  notificationQuote,
  notificationSentence,
} from "./notification-kind";
import { NotificationIcon } from "./notification-icon";
import { NOTIFICATION_FILTERS, type NotificationFilter, type NotificationRow } from "./types";

const m = messages.notificationsPage;

const FILTER_LABEL: Record<NotificationFilter, (unreadCount: number) => string> = {
  all: () => m.filterAll,
  unread: (count) => m.filterUnread(count),
  events: () => m.filterEvents,
  replies: () => m.filterReplies,
  pages: () => m.filterPages,
};

function groupRows(rows: NotificationRow[]): { label: string; rows: NotificationRow[] }[] {
  const today = formatSltDateKey(new Date().toISOString());
  const weekAgo = formatSltDateKey(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString());
  const groups = new Map<string, NotificationRow[]>();
  for (const row of rows) {
    const key = !row.readAt
      ? m.groupNew
      : formatSltDateKey(row.createdAt) === today
        ? m.groupToday
        : formatSltDateKey(row.createdAt) >= weekAgo
          ? m.groupThisWeek
          : m.groupEarlier;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(row);
  }
  return [m.groupNew, m.groupToday, m.groupThisWeek, m.groupEarlier]
    .filter((label) => groups.has(label))
    .map((label) => ({ label, rows: groups.get(label)! }));
}

export function NotificationsList({
  initialRows,
  initialCursor,
  filter,
  unreadCount: initialUnreadCount,
}: {
  initialRows: NotificationRow[];
  initialCursor: number | null;
  filter: NotificationFilter;
  unreadCount: number;
}) {
  const [rows, setRows] = useState(initialRows);
  const [cursor, setCursor] = useState(initialCursor);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [pending, startTransition] = useTransition();

  function loadMore() {
    if (!cursor) return;
    setLoadError(false);
    startTransition(async () => {
      const result = await loadMoreNotificationsAction({ filter, cursor });
      if (result.ok) {
        setRows((prev) => [...prev, ...result.rows]);
        setCursor(result.nextCursor);
      } else {
        setLoadError(true);
      }
    });
  }

  function markAllRead() {
    startTransition(async () => {
      const result = await markNotificationsReadAction(null);
      if (result.ok) {
        const now = new Date().toISOString();
        setRows((prev) => prev.map((r) => (r.readAt ? r : { ...r, readAt: now })));
        setUnreadCount(0);
      }
    });
  }

  function deleteOne(id: number) {
    setBusyId(id);
    startTransition(async () => {
      const result = await deleteNotificationAction(id);
      setBusyId(null);
      if (result.ok) {
        setRows((prev) => prev.filter((r) => r.id !== id));
        setUnreadCount((prev) => (rows.find((r) => r.id === id)?.readAt ? prev : Math.max(0, prev - 1)));
      }
    });
  }

  function clearAll() {
    startTransition(async () => {
      const result = await clearAllNotificationsAction();
      if (result.ok) {
        setRows([]);
        setCursor(null);
        setUnreadCount(0);
        setConfirmingClear(false);
      }
    });
  }

  const groups = groupRows(rows);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-fg">{m.title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          {unreadCount > 0 ? (
            <button type="button" className="btn-secondary" disabled={pending} onClick={markAllRead}>
              {pending ? m.markingAllRead : m.markAllRead}
            </button>
          ) : null}
          {rows.length > 0 ? (
            confirmingClear ? (
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-fg-muted">{m.clearAllConfirm}</span>
                <button type="button" className="btn-secondary !border-danger !text-danger" disabled={pending} onClick={clearAll}>
                  {pending ? m.clearing : m.clearAllConfirmButton}
                </button>
                <button type="button" className="nav-link !px-0" disabled={pending} onClick={() => setConfirmingClear(false)}>
                  {m.cancel}
                </button>
              </span>
            ) : (
              <button type="button" className="nav-link !px-0" onClick={() => setConfirmingClear(true)}>
                {m.clearAll}
              </button>
            )
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {NOTIFICATION_FILTERS.map((f) => (
          <Link
            key={f}
            href={f === "all" ? "/me/notifications" : `/me/notifications?filter=${f}`}
            prefetch={false}
            className={filter === f ? "chip-active" : "chip"}
            aria-current={filter === f ? "page" : undefined}
          >
            {FILTER_LABEL[f](unreadCount)}
          </Link>
        ))}
      </div>

      {rows.length === 0 ? (
        <p className="card text-center text-fg-muted">{m.empty}</p>
      ) : (
        groups.map((group) => (
          <section key={group.label} className="flex flex-col gap-2">
            <h2 className="eyebrow">{group.label}</h2>
            <ul className="flex flex-col gap-2">
              {group.rows.map((row) => {
                const gone = isTargetGone(row.kind, row.eventId, row.pageId);
                const sentence = notificationSentence(row.kind, row.params);
                const quote = notificationQuote(row.kind, row.params);
                return (
                  <li key={row.id} className="card relative flex items-start gap-3 !p-4" data-testid="notification-row">
                    <span aria-hidden="true" className="notif-row-icon">
                      <NotificationIcon group={notificationIconGroup(row.kind)} />
                    </span>
                    <div className="flex flex-1 flex-col gap-1">
                      <p className="text-sm text-fg">
                        {sentence}
                        {row.count > 1 ? ` (${row.count})` : ""}
                      </p>
                      {quote ? <p className="text-sm italic text-fg-muted">&ldquo;{quote}&rdquo;</p> : null}
                      <div className="flex flex-wrap items-center gap-3">
                        <time className="meta-mono" dateTime={row.createdAt}>
                          {formatRelativeTime(row.createdAt)}
                        </time>
                        {row.link ? (
                          gone ? (
                            <span className="text-sm text-fg-subtle">{m.unavailable}</span>
                          ) : (
                            <Link href={row.link} prefetch={false} className="nav-link !px-0 text-sm">
                              {notificationActionLabel(row.kind)}
                            </Link>
                          )
                        ) : null}
                        <button
                          type="button"
                          className="nav-link !px-0 text-sm"
                          disabled={pending && busyId === row.id}
                          onClick={() => deleteOne(row.id)}
                        >
                          {busyId === row.id ? m.deletingOne : m.deleteOne}
                        </button>
                      </div>
                    </div>
                    {!row.readAt ? <span aria-hidden="true" className="notif-row-dot" data-testid="unread-dot" /> : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}

      {cursor ? (
        <div className="flex flex-col items-start gap-2">
          <button type="button" className="btn-secondary" disabled={pending} onClick={loadMore}>
            {pending ? m.loading : m.loadMore}
          </button>
          {loadError ? <p className="text-sm text-danger">{m.loadError}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
