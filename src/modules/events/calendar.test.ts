import { describe, expect, it } from "vitest";
import { createEventCalendar, formatCalendarLocation, googleCalendarUrl } from "./calendar";

describe("calendar exports (FR-CAL-1, FR-CAL-2)", () => {
  it("preserves the instant, escapes calendar text, and folds long UTF-8 lines", () => {
    const title = "කොළඹ Tech, workshop; ".repeat(5).trim();
    const event = {
      title,
      startsAt: "2026-12-12T18:00:00+05:30",
      endsAt: "2026-12-12T20:00:00+05:30",
      location: "Colombo, Sri Lanka",
      url: "https://techhub.example/e/workshop",
    };
    const file = createEventCalendar(event, new Date("2026-12-06T00:00:00Z"));
    expect(file).toContain("DTSTART:20261212T123000Z\r\nDTEND:20261212T143000Z");
    expect(file.replace(/\r\n /g, "")).toContain(`SUMMARY:${title.replace(/([,;])/g, "\\$1")}`);
    expect(file.replace(/\r\n /g, "")).toContain(`URL:${event.url}`);
    expect(file.replace(/\r\n /g, "")).toContain(`DESCRIPTION:${event.url}`);
    for (const line of file.split("\r\n")) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    const google = new URL(googleCalendarUrl(event));
    expect(google.searchParams.get("dates")).toBe("20261212T123000Z/20261212T143000Z");
    expect(google.searchParams.get("text")).toBe(title);
    expect(google.searchParams.get("location")).toBe(event.location);
    expect(google.searchParams.get("details")).toBe(event.url);
  });

  it("produces UTC Z times and a stable UID across repeated downloads (FR-CAL-2)", () => {
    const event = {
      title: "Colombo AI Meetup",
      startsAt: "2026-12-12T18:00:00+05:30",
      endsAt: "2026-12-12T20:30:00+05:30",
      location: "Hatch Works, 14 Sir Baron Jayatilaka Mawatha, Colombo",
      url: "https://techhub.exposition.lk/e/colombo-ai-meetup",
    };
    const first = createEventCalendar(event, new Date("2026-12-01T00:00:00Z"));
    const second = createEventCalendar(event, new Date("2026-12-10T12:00:00Z"));

    const uidLine = `UID:${event.url}`;
    expect(first).toContain(uidLine);
    expect(second).toContain(uidLine);
    expect(first).toMatch(/DTSTART:\d{8}T\d{6}Z/);
    expect(first).toMatch(/DTEND:\d{8}T\d{6}Z/);
    expect(first).toContain("LOCATION:Hatch Works\\, 14 Sir Baron Jayatilaka Mawatha\\, Colombo");
  });

  it("formats venue name, address, and city for physical/hybrid events and Online for online events", () => {
    expect(
      formatCalendarLocation({
        mode: "in_person",
        venueName: "Hatch Works",
        address: "14 Sir Baron Jayatilaka Mawatha",
        city: "Colombo",
      }),
    ).toBe("Hatch Works, 14 Sir Baron Jayatilaka Mawatha, Colombo");

    expect(
      formatCalendarLocation({
        mode: "hybrid",
        venueName: "SLIIT Auditorium",
        address: null,
        city: "Malabe",
      }),
    ).toBe("SLIIT Auditorium, Malabe");

    expect(
      formatCalendarLocation({
        mode: "online",
        venueName: "Ignored",
        address: "Ignored",
        city: "Colombo",
      }),
    ).toBe("Online");
  });
});
