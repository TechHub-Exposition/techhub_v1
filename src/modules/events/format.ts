import { messages } from "@/lib/messages/en";

export function formatCardDetails(event: { mode: "in_person" | "online" | "hybrid"; city: string | null; priceLkr: number | null }) {
  const format = messages.search.modes[event.mode];
  const location = event.mode !== "online" && event.city ? `${format} · ${event.city}` : format;
  const price = event.priceLkr === null
    ? null
    : event.priceLkr === 0 ? messages.home.free : `LKR ${event.priceLkr.toLocaleString("en-LK")}`;
  return { location, price };
}

/** Event dates in Sri Lanka time (C-4, NFR-L10N-1), e.g. "Sat, Dec 12, 2026, 6:00 PM". */
const dateTime = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Colombo",
});

export function formatEventDate(iso: string): string {
  return dateTime.format(new Date(iso));
}

const day = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Colombo",
});

const time = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Colombo",
});

export function formatEventDay(iso: string) {
  return day.format(new Date(iso));
}

export function formatEventTime(iso: string) {
  return time.format(new Date(iso));
}

const parts = new Intl.DateTimeFormat("en-US", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Colombo" });
const shortDay = new Intl.DateTimeFormat("en-US", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Colombo" });

/** "Sat, Jan 9", for dates near the event, whose year is already on screen. */
export function formatShortDay(iso: string) {
  return shortDay.format(new Date(iso));
}

/** The pieces of a calendar-style date block, in Sri Lanka time. */
export function dateBlockParts(iso: string) {
  const get = (type: string) => parts.formatToParts(new Date(iso)).find((part) => part.type === type)?.value ?? "";
  return { month: get("month"), day: get("day"), weekday: get("weekday"), year: get("year") };
}

/** "9 hours" within a day, else the number of calendar days in Sri Lanka time. */
export function eventLength(startsAt: string, endsAt: string): string {
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  const hours = Math.max(1, Math.round((end - start) / 3_600_000));
  if (hours < 24) return messages.eventCard.hours(hours);
  const sltDay = (ms: number) => Math.floor((ms + 5.5 * 3_600_000) / 86_400_000);
  return messages.eventCard.days(sltDay(end - 1) - sltDay(start) + 1);
}
