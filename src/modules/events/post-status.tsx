"use client";
import { messages } from "@/lib/messages/en";
import { formatEventDate, formatShortDay } from "./format";
import { nextDate, registrationWindow, relativeDay, type TimelineDate } from "./key-dates";
import { useNow } from "./use-now";

const m = messages.keyDates;
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The countdown under a post's title, and whether registration has closed (FR-TYPE-21). */
export function PostCountdown({ startsAt, endsAt, timeline, renderedAt, registers }: { startsAt: string; endsAt: string; timeline: TimelineDate[]; renderedAt: number; registers: boolean }) {
  const now = useNow(renderedAt);
  const ongoing = Date.parse(startsAt) <= now && now < Date.parse(endsAt);
  const main = timeline.find((date) => date.kind === "main_event" && date.title !== m.eventDay);
  // "Final in 5 weeks" when the organizer named the last day, else "In 5 weeks" to the start.
  const named = main ? `${main.title} ${relativeDay(main.at, now)}` : capitalize(relativeDay(startsAt, now));
  const registration = registrationWindow(timeline, now);
  return (
    <p className="post-countdown">
      <strong>{ongoing && !main ? messages.eventCard.ongoingUntil(formatEventDate(endsAt)) : named}</strong>
      {registers && registration.state === "closed" && <span>{m.registrationClosed}</span>}
      {registers && registration.state === "upcoming" && <span>{m.registrationOpens(formatShortDay(registration.opensAt))}</span>}
    </p>
  );
}

/** With too few dates for a timeline, the next one before the event as a single line (FR-TYPE-20). */
export function NextDateLine({ timeline, renderedAt }: { timeline: TimelineDate[]; renderedAt: number }) {
  const now = useNow(renderedAt);
  const next = nextDate(timeline, now);
  if (!next || next.kind === "main_event") return null;
  return (
    <p className="post-next">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
      <span><strong>{next.title} {relativeDay(next.at, now)}</strong> <time dateTime={next.at}>{formatShortDay(next.at)}</time></span>
    </p>
  );
}
