import { describe, expect, it } from "vitest";
import { landingPath, landingPathsForEvent } from "./landing";
import {
  filtersForEvent,
  introWordMap,
  landingEventsOf,
  landingSitemapEntries,
  landingSitemapFiles,
  type LandingSitemapEvent,
  type SitemapEventRecord,
} from "./sitemap-landing";

const NOW = new Date("2026-12-09T00:00:00Z");

function ev(over: Partial<LandingSitemapEvent> = {}): LandingSitemapEvent {
  return {
    type: "meetups",
    subtype: null,
    city: "colombo",
    topics: ["ai"],
    mode: "in_person",
    institutionSlug: null,
    startsAt: "2026-12-20T10:00:00+05:30",
    endsAt: "2026-12-20T13:00:00+05:30",
    updatedAt: "2026-12-01T00:00:00Z",
    ...over,
  };
}
const times = (n: number, over: Partial<LandingSitemapEvent> = {}) => Array.from({ length: n }, () => ev(over));
const copy = new Map([
  ["type:meetups", 120],
  ["city:colombo", 120],
]);
const pathsOf = (events: LandingSitemapEvent[], words = copy) =>
  landingSitemapEntries(events, words, NOW).map((e) => e.path);

describe("filtersForEvent", () => {
  it("covers the same landing pages as landingPathsForEvent", () => {
    const e = ev({ subtype: "workshop", topics: ["ai", "web"], mode: "hybrid", institutionSlug: "uom" });
    const mine = new Set(filtersForEvent(e, NOW).map(landingPath));
    const theirs = landingPathsForEvent({
      type: e.type,
      subtype: e.subtype,
      city: e.city,
      topics: e.topics,
      institutionSlug: e.institutionSlug,
      mode: e.mode,
      startsAt: e.startsAt,
    });
    expect([...mine].sort()).toEqual([...theirs].sort());
  });
});

describe("landingSitemapEntries (FR-SEO-5, FR-SEO-9)", () => {
  it("lists pages with enough events and skips duplicates of broader pages", () => {
    // 3 upcoming events, all meetups in Colombo in December: the type page, the city page and the
    // month page are real; type+city and type+city+month list exactly the same events, so they are not.
    expect(pathsOf(times(3))).toEqual(["/events/2026-12", "/events/in/colombo", "/events/meetups"]);
  });

  it("skips a page with fewer than 3 upcoming and fewer than 5 past events", () => {
    expect(pathsOf(times(2))).toEqual([]);
  });

  it("skips facets that need an admin intro until it has 80 words", () => {
    const thin = new Map([["type:meetups", 79]]);
    expect(pathsOf(times(3), thin)).toEqual(["/events/2026-12"]); // the month page needs no copy
  });

  it("counts 5 events from the past 12 months, but ignores older ones", () => {
    const recent = times(5, { startsAt: "2026-06-10T10:00:00+05:30", endsAt: "2026-06-10T13:00:00+05:30" });
    expect(pathsOf(recent)).toContain("/events/meetups");
    const old = times(5, { startsAt: "2025-10-10T10:00:00+05:30", endsAt: "2025-10-10T13:00:00+05:30" });
    expect(pathsOf(old)).toEqual([]);
  });

  it("uses the newest updated_at among the page's events as lastmod", () => {
    const events = [
      ev({ updatedAt: "2026-12-01T00:00:00Z" }),
      ev({ updatedAt: "2026-12-05T08:00:00Z" }),
      ev({ updatedAt: "2026-12-03T00:00:00Z" }),
    ];
    const type = landingSitemapEntries(events, copy, NOW).find((e) => e.path === "/events/meetups");
    expect(type?.lastModified).toBe("2026-12-05T08:00:00Z");
  });

  it("counts an event once per page even when a topic is repeated", () => {
    expect(pathsOf(times(2, { topics: ["ai", "ai"] }))).toEqual([]);
  });
});

describe("landingSitemapFiles", () => {
  it("is empty without entries and names the first file landing.xml", () => {
    expect(landingSitemapFiles([])).toEqual([]);
    const files = landingSitemapFiles([{ path: "/events/meetups" }]);
    expect(files.map((f) => f.name)).toEqual(["landing.xml"]);
  });
});

describe("landingEventsOf", () => {
  it("drops cancelled events and keeps only the landing fields", () => {
    const record: SitemapEventRecord = {
      slug: "a",
      type: "meetups",
      subtype: null,
      city: "colombo",
      topics: ["ai"],
      mode: "in_person",
      institutionSlug: null,
      startsAt: "2026-12-20T10:00:00+05:30",
      endsAt: "2026-12-20T13:00:00+05:30",
      updatedAt: "2026-12-01T00:00:00Z",
      cancelled: false,
    };
    const out = landingEventsOf([record, { ...record, slug: "b", cancelled: true }]);
    expect(out).toEqual([ev()]);
  });
});

describe("introWordMap", () => {
  it("maps facet:key to the intro's word count and treats a missing intro as 0", () => {
    const map = introWordMap([
      { facet: "type", key: "meetups", intro_md: "one two three" },
      { facet: "city", key: "kandy", intro_md: null },
    ]);
    expect(map.get("type:meetups")).toBe(3);
    expect(map.get("city:kandy")).toBe(0);
  });
});
