import { messages } from "@/lib/messages/en";

export function formatCardDetails(event: { mode: "in_person" | "online" | "hybrid"; city: string | null; priceLkr: number | null }) {
  const format = messages.search.modes[event.mode];
  const location = event.mode !== "online" && event.city ? `${format} · ${event.city}` : format;
  const price = event.priceLkr === null
    ? messages.eventDetail.priceNotSet
    : event.priceLkr === 0 ? messages.home.free : `LKR ${event.priceLkr.toLocaleString("en-LK")}`;
  return { location, price };
}

/** Event dates in Sri Lanka time (C-4, NFR-L10N-1), e.g. "Sat 12 Dec 2026, 6:00 pm". */
export function eventCardImage(slug: string) {
  const hash = Array.from(slug).reduce((value, char) => (value * 31 + char.charCodeAt(0)) >>> 0, 0);
  return `/images/event-cards/event-${(hash % 8) + 1}.jpg`;
}

const dateTime = new Intl.DateTimeFormat("en-GB", {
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

const day = new Intl.DateTimeFormat("en-GB", {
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
