import { messages } from "@/lib/messages/en";

export const SLT_TIME_ZONE = "Asia/Colombo";

/** C-4: Format an ISO timestamp as "YYYY-MM-DD" in Sri Lanka time (Asia/Colombo). */
export function formatSltDateKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SLT_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** C-4: Turn a "YYYY-MM-DD" SLT day key (from formatSltDateKey) into a heading like "Sun, 20 Dec 2026". */
export function formatSltDayHeading(dateKey: string): string {
  const date = new Date(`${dateKey}T12:00:00+05:30`);
  if (Number.isNaN(date.getTime())) return dateKey;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: SLT_TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

/** C-4: Format an ISO timestamp as "HH:mm" (24-hour) in Sri Lanka time (Asia/Colombo). */
export function formatSltTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: SLT_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

/**
 * C-4: Format timestamptz values in Asia/Colombo (SLT) regardless of server or test timezone.
 */
export function formatEventDateTimeSlt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  const formatted = new Intl.DateTimeFormat("en-LK", {
    timeZone: SLT_TIME_ZONE,
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);

  return `${formatted} SLT`;
}

/** FR-CMT-3: a short relative time ("just now", "5m ago", "3d ago"); pair with the absolute SLT
 * time (formatEventDateTimeSlt) on hover - this alone doesn't say which timezone the clock reads. */
export function formatRelativeTime(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  const seconds = Math.max(0, Math.round((now.getTime() - date.getTime()) / 1000));
  const t = messages.relativeTime;
  if (seconds < 60) return t.justNow;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return t.minutes(minutes);
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t.hours(hours);
  const days = Math.round(hours / 24);
  if (days < 30) return t.days(days);
  const months = Math.round(days / 30);
  if (months < 12) return t.months(months);
  const years = Math.round(months / 12);
  return t.years(years);
}
