import { messages } from "@/lib/messages/en";

function timestamp(iso: string) {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

type CalendarLocationInput = {
  mode: "in_person" | "online" | "hybrid";
  venueName?: string | null;
  address?: string | null;
  city?: string | null;
};

/** Formats event location consistently for Google Calendar and .ics exports (FR-CAL-1). */
export function formatCalendarLocation({ mode, venueName, address, city }: CalendarLocationInput): string {
  if (mode === "online") {
    return messages.home.online;
  }
  return [venueName, address, city].filter(Boolean).join(", ");
}

type CalendarEvent = {
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
  url: string;
};

export function googleCalendarUrl(event: CalendarEvent): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: `${timestamp(event.startsAt)}/${timestamp(event.endsAt)}`,
    location: event.location,
    details: event.url,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

function calendarText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\r\n|[\r\n]/g, "\\n").replace(/([,;])/g, "\\$1");
}

// RFC 5545 folds lines at 75 UTF-8 bytes and preserves complete code points.
function foldCalendarLine(line: string): string {
  const encoder = new TextEncoder();
  let bytes = 0;
  let result = "";
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += character;
    bytes += size;
  }
  return result;
}

export function createEventCalendar(event: CalendarEvent, now = new Date()): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Techhub by Exposition//Event Calendar//EN",
    "BEGIN:VEVENT",
    `UID:${event.url}`,
    `DTSTAMP:${timestamp(now.toISOString())}`,
    `DTSTART:${timestamp(event.startsAt)}`,
    `DTEND:${timestamp(event.endsAt)}`,
    `SUMMARY:${calendarText(event.title)}`,
    `LOCATION:${calendarText(event.location)}`,
    `DESCRIPTION:${calendarText(event.url)}`,
    `URL:${event.url}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].map(foldCalendarLine).join("\r\n");
}
