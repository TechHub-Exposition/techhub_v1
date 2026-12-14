import Link from "next/link";
import { messages } from "@/lib/messages/en";
import { CalendarBoard, type CalendarDayItem } from "./calendar-board";
import { addMonths, buildMonthGrid, currentSltMonth, isMonthInWindow, monthParam, monthRange, sltDayKey, type CalendarMonth } from "./calendar-month";
import { formatEventTime } from "./format";
import { eventPath } from "./paths";
import { getCalendarCounts, getCalendarEvents } from "./queries";

const L = messages.calendar;
const monthTitle = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

export function calendarPath(target: CalendarMonth): string {
  return `/calendar/${monthParam(target)}`;
}

/**
 * /calendar (FR-DISC calendar view): a month grid of approved events, past ones included, with a
 * day panel. ISR-safe: public client only. "Today" is as of the last render (revalidate 3600).
 */
export async function CalendarMonthView({ month }: { month?: CalendarMonth }) {
  const now = new Date();
  const current = currentSltMonth(now);
  const target = month ?? current;
  const [events, counts] = await Promise.all([
    getCalendarEvents(monthRange(target)),
    getCalendarCounts(target.year),
  ]);
  const days: Record<string, CalendarDayItem[]> = {};
  for (const event of events) {
    const key = sltDayKey(event.startsAt);
    const meta = [event.hostName, event.place ?? messages.search.modes.online].filter(Boolean).join(" · ");
    (days[key] ??= []).push({ slug: event.slug, href: eventPath(event.slug), title: event.title, time: formatEventTime(event.startsAt), startsAt: event.startsAt, typeName: event.typeName, meta });
  }
  const cells = buildMonthGrid(target);
  const todayKey = sltDayKey(now);
  const inMonth = (key: string) => cells.some((c) => c.inMonth && c.key === key);
  const initialKey = inMonth(todayKey) ? todayKey : Object.keys(days)[0] ?? cells.find((c) => c.inMonth)!.key;
  const prev = addMonths(target, -1);
  const next = addMonths(target, 1);
  const title = monthTitle.format(new Date(Date.UTC(target.year, target.month - 1, 1)));
  const isCurrent = target.year === current.year && target.month === current.month;

  return (
    <div className="cal">
      <header className="cal-head">
        <h1>{L.heading}</h1>
        <div className="cal-nav">
          {isMonthInWindow(prev, now) ? <Link href={calendarPath(prev)} prefetch={false} className="cal-step" aria-label={L.prev}>‹</Link> : <span className="cal-step" aria-hidden="true" />}
          <strong className="cal-month" aria-live="polite">{title}</strong>
          {isMonthInWindow(next, now) ? <Link href={calendarPath(next)} prefetch={false} className="cal-step" aria-label={L.next}>›</Link> : <span className="cal-step" aria-hidden="true" />}
          {!isCurrent && <Link href="/calendar" prefetch={false} className="cal-today">{L.today}</Link>}
        </div>
        <p className="cal-count">{L.monthCount(events.length)}</p>
      </header>
      <CalendarBoard key={monthParam(target)} counts={counts} current={current} target={target} cells={cells} days={days} todayKey={todayKey} initialKey={initialKey} />
    </div>
  );
}
