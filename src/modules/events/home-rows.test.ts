import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { buildHomeRows, showRecentlyHeld, thisWeekEvents } from "./home-rows";
import type { EventCard } from "./queries";

const card = (slug: string, type: string, startsAt: string): EventCard => ({
  slug, title: slug, startsAt, endsAt: startsAt, hostName: null, hostVerified: false, addedByTechhub: false, autoApproved: false,
  type, typeName: type.toUpperCase(), subtype: null, subtypeName: null, city: null, mode: "online",
  priceLkr: null, coverPath: null, hostHref: null,
});

describe("buildHomeRows", () => {
  // Wed 16 Dec 2026, 10:00 Sri Lanka time; the week ends Mon 21 Dec 00:00 SLT.
  const now = new Date("2026-12-16T04:30:00Z");

  it("puts this week first, then types busiest first, and hides empty rows", () => {
    const rows = buildHomeRows([
      card("a", "meetups", "2026-12-18T12:00:00Z"),
      card("b", "hackathons", "2026-12-28T12:00:00Z"),
      card("c", "hackathons", "2027-01-05T12:00:00Z"),
    ], now);
    expect(rows.map((r) => r.id)).toEqual(["this-week", "type-hackathons", "type-meetups"]);
    expect(rows[0].events.map((e) => e.slug)).toEqual(["a"]);
    expect(rows[1].href).toBe("/events/hackathons");
    expect(rows[0].href).toBe("/feed?date=this-week");
  });

  it("drops the this-week row when nothing starts before Sunday ends", () => {
    const rows = buildHomeRows([card("b", "workshops", "2026-12-21T00:00:00Z")], now);
    expect(rows.map((r) => r.id)).toEqual(["type-workshops"]);
  });

  it("caps each row at 12 cards", () => {
    const many = Array.from({ length: 20 }, (_, i) => card(`e${i}`, "meetups", "2027-01-10T12:00:00Z"));
    expect(buildHomeRows(many, now)[0].events).toHaveLength(12);
  });
});

describe("thisWeekEvents", () => {
  it("keeps events that start before Sunday ends, Sri Lanka time", () => {
    const now = new Date("2026-12-16T04:30:00Z");
    const kept = thisWeekEvents([
      card("ongoing", "meetups", "2026-01-11T00:00:00Z"),
      card("now", "meetups", now.toISOString()),
      card("sun-late", "meetups", "2026-12-20T18:00:00Z"),
      card("mon", "meetups", "2026-12-20T18:30:00Z"),
    ], now);
    expect(kept.map((e) => e.slug)).toEqual(["now", "sun-late"]);
  });
});

describe("showRecentlyHeld", () => {
  it("shows recently held events only while fewer than 6 are upcoming (FR-DISC-8a)", () => {
    expect(showRecentlyHeld(0)).toBe(true);
    expect(showRecentlyHeld(5)).toBe(true);
    expect(showRecentlyHeld(6)).toBe(false);
  });
});
