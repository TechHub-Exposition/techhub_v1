"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { messages } from "@/lib/messages/en";
import { addMonths, buildYearGrid, MONTH_WINDOW, monthParam, type CalendarMonth } from "./calendar-month";

const L = messages.calendar;
const dateLabel = new Intl.DateTimeFormat("en-GB", {
  weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});
const directions: Record<string, number> = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };

export function CalendarYear({ target, current, counts, selected, todayKey, onSelect }: {
  target: CalendarMonth;
  current: CalendarMonth;
  counts: Record<string, number>;
  selected: string;
  todayKey: string;
  onSelect: (key: string) => void;
}) {
  const { year } = target;
  const { dates, weeks } = useMemo(() => buildYearGrid(year), [year]);
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const [preview, setPreview] = useState<string>();
  const scroll = useRef<HTMLDivElement>(null);
  const first = monthParam(addMonths(current, -MONTH_WINDOW));
  const last = monthParam(addMonths(current, MONTH_WINDOW));
  const month = monthParam(target);
  const available = (key: string) => key >= first && key <= last;
  const labels = useMemo(() => Object.fromEntries(dates.map(({ key }) => [
    key, `${dateLabel.format(new Date(key))} · ${L.eventCount(counts[key] ?? 0)}`,
  ])), [dates, counts]);

  useEffect(() => {
    const box = scroll.current;
    const day = box?.querySelector<HTMLElement>('[data-selected]');
    if (!box || !day) return;
    const center = () => { box.scrollLeft = day.offsetLeft + (day.offsetWidth - box.clientWidth) / 2; };
    center();
    const observer = new ResizeObserver(center);
    observer.observe(box);
    return () => observer.disconnect();
  }, [selected]);

  function move(event: KeyboardEvent<HTMLAnchorElement>, index: number) {
    const delta = directions[event.key];
    if (!delta) return;
    event.preventDefault();
    scroll.current?.querySelector<HTMLAnchorElement>(`a[data-index="${index + delta}"]`)?.focus();
  }

  function yearLink(delta: number) {
    const key = monthParam(addMonths(target, delta * 12));
    return available(key) ? (
      <Link className="cal-step" prefetch={false} href={`/calendar/${key}`} aria-label={delta < 0 ? L.prevYear : L.nextYear}>
        {delta < 0 ? "‹" : "›"}
      </Link>
    ) : <span className="cal-step" aria-hidden="true" />;
  }

  return (
    <section className="cal-year" aria-label={L.yearLabel(year)}>
      <div className="cal-year-head">
        <h2>{L.eventCount(total)} <span>· {year}</span></h2>
        <div className="cal-nav">{yearLink(-1)}{yearLink(1)}</div>
      </div>
      <div className="cal-year-body">
        <div className="cal-year-days" aria-hidden="true">
          {[0, 2, 4].map(i => <span key={i} style={{ gridRow: i + 2 }}>{L.weekdays[i]}</span>)}
        </div>
        <div className="cal-year-scroll" ref={scroll}>
          <div className="cal-year-grid" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}>
            {dates.map(({ key, week }) => key.endsWith("-01") && (
              <span key={key} aria-hidden="true" data-active={key.startsWith(month) || undefined}
                style={{ gridColumn: week + 1, gridRow: 1 }}>{L.months[Number(key.slice(5, 7)) - 1]}</span>
            ))}
            {dates.map(({ key, week, weekday }, index) => {
              const value = counts[key] ?? 0;
              const style = { gridColumn: week + 1, gridRow: weekday + 2 };
              const destination = key.slice(0, 7);
              if (!available(destination)) return <span key={key} className="cal-square" style={style} data-level={Math.min(value, 4)} />;
              return (
                <a key={key} className="cal-square" style={style} data-index={index}
                  href={`/calendar/${destination}#day-${key}`}
                  data-level={Math.min(value, 4)} data-selected={selected === key || undefined}
                  aria-current={key === todayKey ? "date" : undefined} aria-label={labels[key]}
                  tabIndex={selected === key ? 0 : -1}
                  onKeyDown={event => move(event, index)}
                  onFocus={() => setPreview(key)} onBlur={() => setPreview(undefined)}
                  onMouseEnter={() => setPreview(key)} onMouseLeave={() => setPreview(undefined)}
                  onClick={event => {
                    if (destination !== month || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                    onSelect(key);
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>
      <div className="cal-year-footer">
        <span>{labels[preview ?? selected]}</span>
        <div className="cal-year-scale">
          {L.fewer}
          {[0, 1, 2, 3, 4].map(level => <i key={level} className="cal-square" data-level={level} />)}
          {L.moreEvents}
        </div>
      </div>
    </section>
  );
}
