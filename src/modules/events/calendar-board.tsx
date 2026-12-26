"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { messages } from "@/lib/messages/en";
import { CalendarYear } from "./calendar-year";
import type { CalendarCell, CalendarMonth } from "./calendar-month";

export type CalendarDayItem = { slug: string; href: string; title: string; time: string; startsAt: string; typeName: string; meta: string };

const L = messages.calendar;
const CHIPS_PER_DAY = 2;

const dayTitle = new Intl.DateTimeFormat("en-US", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

function subscribeDay(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

function readDay() {
  return window.location.hash.startsWith("#day-") ? window.location.hash.slice(5) : "";
}

/**
 * Month grid plus the selected day's events. The server passes everything for the month, so picking
 * a day needs no request. Chips are real links (crawlable); the day button sits underneath them.
 */
export function CalendarBoard({ cells, days, todayKey, initialKey, counts, current, target, nextEvent }: {
  counts: Record<string, number> | null;
  current: CalendarMonth;
  target: CalendarMonth;
  cells: CalendarCell[];
  days: Record<string, CalendarDayItem[]>;
  todayKey: string;
  initialKey: string;
  /** Shown when the opening day is empty, so the calendar never opens on nothing. */
  nextEvent?: { href: string; title: string; startsAt: string; when: string };
}) {
  const linkedDay = useSyncExternalStore(subscribeDay, readDay, () => "");
  const [choice, setChoice] = useState<{ day: string; hash: string }>();
  const selected = choice?.hash === linkedDay ? choice.day
    : cells.some(cell => cell.inMonth && cell.key === linkedDay) ? linkedDay : initialKey;
  const setSelected = (day: string) => setChoice({ day, hash: linkedDay });
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!choice && linkedDay !== selected) return;
    const node = panel.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const phone = window.matchMedia("(max-width: 47.99rem)").matches;
    // Phones need the whole panel in view. Wider screens only when it is out of sight, which
    // happens after picking a day in the year overview below the month.
    if (phone ? rect.top >= 64 && rect.bottom <= window.innerHeight - 80 : rect.top < window.innerHeight - 160 && rect.bottom > 160) return;
    node.focus({ preventScroll: true });
    node.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }, [choice, linkedDay, selected]);
  const items = days[selected] ?? [];
  return (
    <>
    <div className="cal-layout">
      <div className="cal-grid-wrap">
        <div className="cal-weekdays" aria-hidden="true">
          {L.weekdays.map((d) => <span key={d}>{d}</span>)}
        </div>
        <div className="cal-grid">
          {cells.map((cell) => {
            const list = cell.inMonth ? days[cell.key] ?? [] : [];
            const label = `${dayTitle.format(new Date(`${cell.key}T00:00:00Z`))}${list.length ? `, ${L.eventCount(list.length)}` : ""}`;
            return (
              <div key={cell.key} className="cal-cell" data-out={!cell.inMonth || undefined} data-past={cell.key < todayKey || undefined} data-selected={cell.key === selected || undefined}>
                {cell.inMonth ? (
                  <button type="button" className="cal-day" aria-pressed={cell.key === selected} aria-label={label} onClick={() => setSelected(cell.key)}>
                    <span className="cal-num" data-today={cell.key === todayKey || undefined}>{cell.day}</span>
                  </button>
                ) : <span className="cal-day"><span className="cal-num">{cell.day}</span></span>}
                {list.length > 0 && (
                  <>
                    <span className="cal-dots" aria-hidden="true">{list.slice(0, 3).map((e) => <span key={e.slug} />)}</span>
                    <span className="cal-chips">
                      {list.slice(0, CHIPS_PER_DAY).map((e) => <Link key={e.slug} href={e.href} prefetch={false} className="cal-chip">{e.title}</Link>)}
                      {list.length > CHIPS_PER_DAY && <span className="cal-more">{L.more(list.length - CHIPS_PER_DAY)}</span>}
                    </span>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <section ref={panel} tabIndex={-1} className="cal-day-panel" aria-live="polite" aria-labelledby="cal-day-heading">
        <p className="cal-day-kicker">{selected === todayKey ? L.today : selected < todayKey ? L.past : L.selectedDay}</p>
        <h2 id="cal-day-heading">{dayTitle.format(new Date(`${selected}T00:00:00Z`))}</h2>
        {items.length === 0 ? (
          <>
          <p className="cal-day-empty">{L.dayEmpty} <Link href="/explore" prefetch={false}>{L.browseExplore} <span aria-hidden="true">→</span></Link></p>
          {nextEvent && selected === initialKey && (
            <div className="cal-next">
              <p>{L.nextEvent}</p>
              <Link href={nextEvent.href} prefetch={false}>{nextEvent.title}</Link>
              <time dateTime={nextEvent.startsAt}>{nextEvent.when}</time>
            </div>
          )}
          </>
        ) : (
          <ul className="cal-day-list">
            {items.map((e) => (
              <li key={e.slug}>
                <time dateTime={e.startsAt} className="cal-day-time">{e.time}</time>
                <span className="cal-day-text">
                  <Link href={e.href} prefetch={false}>{e.title}</Link>
                  <span>{e.meta}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
    {/* After the month: most of the year is empty, and people come for what is on next. */}
    {counts && (
      <CalendarYear target={target} current={current} counts={counts} selected={selected}
        todayKey={todayKey} onSelect={setSelected} />
    )}
    </>
  );
}
