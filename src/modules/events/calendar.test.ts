import { expect, it } from "vitest";
import { createEventCalendar, googleCalendarUrl } from "./calendar";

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
  for (const line of file.split("\r\n")) {
    expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  }
  const google = new URL(googleCalendarUrl(event));
  expect(google.searchParams.get("dates")).toBe("20261212T123000Z/20261212T143000Z");
  expect(google.searchParams.get("text")).toBe(title);
});
