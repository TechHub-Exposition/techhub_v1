"use client";
import { useState } from "react";
import { messages } from "@/lib/messages/en";
import { formatEventTime, formatShortDay } from "./format";
import { MIN_TIMELINE_DATES, isDone, nextDate, relativeDay, todayPosition, type TimelineDate } from "./key-dates";
import { useNow } from "./use-now";

const m = messages.keyDates;
/** Every date gets its own dot up to this many; more would be too small to tap on a phone. */
const MAX_DOTS = 10;

function when(date: TimelineDate) {
  const day = formatShortDay(date.at);
  return date.hasTime ? `${day}, ${formatEventTime(date.at)}` : day;
}

function DateIcon({ done }: { done: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      {done ? <path d="m8 12.3 2.8 2.8 5.4-5.8" /> : <path d="M12 7v5l3 2" />}
    </svg>
  );
}

function DateList({ heading, dates, done }: { heading: string; dates: TimelineDate[]; done: boolean }) {
  if (!dates.length) return null;
  return (
    <div className="key-dates-list" data-done={done || undefined}>
      <p>{heading}</p>
      <ul>
        {dates.map((date) => (
          <li key={date.id}>
            <DateIcon done={done} />
            <time dateTime={date.at}>{when(date)}</time>
            <span>{date.title}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * FR-TYPE-20: an event's key dates as a line of dots. Tapping a dot shows that date; the full list
 * opens below. `expanded` (the event page) always shows the list.
 */
export function KeyDatesTimeline({ dates, renderedAt, expanded = false }: { dates: TimelineDate[]; renderedAt: number; expanded?: boolean }) {
  const now = useNow(renderedAt);
  const [picked, setPicked] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const next = nextDate(dates, now);
  const selected = dates.find((date) => date.id === picked) ?? next ?? dates[dates.length - 1];
  if (!selected) return null;
  const done = dates.filter((date) => isDone(date, now));
  const coming = dates.filter((date) => !isDone(date, now));
  const selectedDone = isDone(selected, now);
  const running = selected.runsFrom !== undefined && !selectedDone && now >= selected.runsFrom;
  const status = !next && picked === null ? m.allDone : selectedDone ? m.done : running ? m.happeningNow : selected === next ? m.nextUp : m.comingUp;

  // With many dates, the dots are the ones around the next date; the list always has them all.
  const nextIndex = next ? dates.indexOf(next) : dates.length;
  const from = Math.max(0, Math.min(nextIndex - 4, dates.length - MAX_DOTS));
  const dots = dates.slice(from, from + MAX_DOTS);
  const today = todayPosition(dots, now);
  const edge = 50 / dots.length;
  const filled = today ?? (dots.every((date) => isDone(date, now)) ? 100 - edge : edge);

  return (
    <div className="key-dates" role="group" aria-label={m.heading}>
      <div className="key-dates-head">
        <div aria-live="polite" className="key-dates-current">
          <p className="key-dates-status" data-done={selectedDone || undefined}>{status}</p>
          <p className="key-dates-title">{selected.title}</p>
          <p className="key-dates-when">{when(selected)}{!selectedDone && !running && `, ${relativeDay(selected.at, now)}`}</p>
        </div>
        {!expanded && (
          <button type="button" className="key-dates-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? m.showLess : m.seeAll(dates.length)}
          </button>
        )}
      </div>
      {dates.length >= MIN_TIMELINE_DATES && (
        <div className="key-dates-track">
          <span className="key-dates-line" aria-hidden="true" style={{ insetInline: `${edge}%` }} />
          <span className="key-dates-line key-dates-line-done" aria-hidden="true" style={{ insetInlineStart: `${edge}%`, width: `${Math.max(0, filled - edge)}%` }} />
          <div className="key-dates-dots" style={{ gridTemplateColumns: `repeat(${dots.length}, minmax(0, 1fr))` }}>
            {dots.map((date) => {
              const isPast = isDone(date, now);
              return (
                <button key={date.id} type="button" className="key-dates-dot" data-state={isPast ? "done" : date === next ? "next" : "todo"} aria-pressed={date === selected} aria-label={m.dotLabel(date.title, when(date), isPast)} title={date.title} onClick={() => setPicked(date.id)}>
                  <i>{isPast && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 4.5 4.5L19 7" /></svg>}</i>
                </button>
              );
            })}
          </div>
          <div className="key-dates-ends" aria-hidden="true">
            <span>{(today === null || today > 24) && formatShortDay(dots[0].at)}</span>
            {today !== null && <span className="key-dates-today" style={{ insetInlineStart: `${today}%` }}>{m.todayMarker}</span>}
            <span>{(today === null || today < 76) && formatShortDay(dots[dots.length - 1].at)}</span>
          </div>
        </div>
      )}
      {(open || expanded) && (
        <div className="key-dates-lists">
          <DateList heading={m.stillToCome} dates={coming} done={false} />
          <DateList heading={m.done} dates={done.toReversed()} done />
        </div>
      )}
    </div>
  );
}
