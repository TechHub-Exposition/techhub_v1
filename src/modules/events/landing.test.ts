import { describe, expect, it } from "vitest";
import {
  broaderFilters,
  landingPathsForEvent,
  eventFacetLinks,
  filterForSegment,
  duplicatesParent,
  isIndexable,
  isValidMonth,
  landingCopyKey,
  landingKind,
  landingPath,
  monthLabel,
  monthOf,
  monthRange,
  neighbourMonths,
  shiftMonth,
  wordCount,
} from "./landing";

describe("landing routes (FR-SEO-8)", () => {
  const cases: [Parameters<typeof landingPath>[0], string][] = [
    [{ type: "hackathons" }, "/events/hackathons"],
    [{ type: "hackathons", subtype: "ctf" }, "/events/hackathons/ctf"],
    [{ city: "colombo" }, "/events/in/colombo"],
    [{ online: true }, "/events/online"],
    [{ type: "hackathons", city: "colombo" }, "/events/hackathons/in/colombo"],
    [{ topic: "ai" }, "/events/topic/ai"],
    [{ institution: "uok" }, "/i/uok"],
    [{ month: "2026-12" }, "/events/2026-12"],
    [{ type: "hackathons", city: "colombo", month: "2026-12" }, "/events/hackathons/in/colombo/2026-12"],
  ];
  it.each(cases)("%j -> %s", (filter, path) => {
    expect(landingPath(filter)).toBe(path);
    expect(landingKind(filter)).not.toBeNull();
  });

  it("generates no other combinations", () => {
    for (const f of [
      {},
      { type: "hackathons", topic: "ai" },
      { city: "colombo", topic: "ai" },
      { type: "hackathons", month: "2026-12" },
      { city: "colombo", month: "2026-12" },
      { subtype: "ctf" },
      { type: "hackathons", subtype: "ctf", city: "colombo" },
    ]) {
      expect(landingKind(f), JSON.stringify(f)).toBeNull();
      expect(() => landingPath(f)).toThrow();
    }
  });

  it("treats online:false as absent", () => {
    expect(landingKind({ type: "hackathons", online: false })).toBe("type");
  });
});

describe("indexability (FR-SEO-9)", () => {
  const copy = 80;
  it("needs 3 upcoming or 5 past events", () => {
    expect(isIndexable({ kind: "city", upcoming: 3, past12m: 0, introWords: copy })).toBe(true);
    expect(isIndexable({ kind: "city", upcoming: 0, past12m: 5, introWords: copy })).toBe(true);
    expect(isIndexable({ kind: "city", upcoming: 2, past12m: 4, introWords: copy })).toBe(false);
    expect(isIndexable({ kind: "city", upcoming: 1, past12m: 0, introWords: copy })).toBe(false);
  });

  it("needs 80 words of admin copy for type, subtype, city, topic and institution", () => {
    for (const kind of ["type", "subtype", "city", "topic", "institution"] as const) {
      expect(isIndexable({ kind, upcoming: 9, past12m: 9, introWords: 79 })).toBe(false);
      expect(isIndexable({ kind, upcoming: 9, past12m: 9, introWords: 80 })).toBe(true);
    }
  });

  it("does not need admin copy for month, online and combination pages", () => {
    for (const kind of ["month", "online", "type-city", "type-city-month"] as const) {
      expect(isIndexable({ kind, upcoming: 3, past12m: 0, introWords: 0 })).toBe(true);
    }
  });

  it("counts words in markdown without link targets or formatting", () => {
    expect(wordCount("## Heading\n\nSome **bold** text and a [link](https://example.com/very/long) here.")).toBe(8);
    expect(wordCount("")).toBe(0);
    expect(wordCount(null)).toBe(0);
  });
});

describe("duplicate landing pages (FR-SEO-9)", () => {
  it("lists the broader pages a combination can duplicate", () => {
    expect(broaderFilters({ type: "hackathons", subtype: "ctf" })).toEqual([{ type: "hackathons" }]);
    expect(broaderFilters({ type: "hackathons", city: "colombo" })).toEqual([
      { city: "colombo" },
      { type: "hackathons" },
    ]);
    expect(broaderFilters({ type: "t", city: "c", month: "2026-12" })).toEqual([
      { type: "t", city: "c" },
      { month: "2026-12" },
    ]);
    expect(broaderFilters({ city: "colombo" })).toEqual([]);
  });

  it("is a duplicate only when both counts match", () => {
    expect(duplicatesParent({ upcoming: 4, past12m: 2 }, { upcoming: 4, past12m: 2 })).toBe(true);
    expect(duplicatesParent({ upcoming: 4, past12m: 2 }, { upcoming: 5, past12m: 2 })).toBe(false);
    expect(duplicatesParent({ upcoming: 4, past12m: 2 }, { upcoming: 4, past12m: 3 })).toBe(false);
  });
});

describe("landing copy keys", () => {
  it("maps facets to landing_copy rows", () => {
    expect(landingCopyKey({ type: "hackathons" })).toEqual({ facet: "type", key: "hackathons" });
    expect(landingCopyKey({ type: "hackathons", subtype: "ctf" })).toEqual({ facet: "subtype", key: "hackathons/ctf" });
    expect(landingCopyKey({ institution: "uok" })).toEqual({ facet: "institution", key: "uok" });
    expect(landingCopyKey({ month: "2026-12" })).toBeNull();
    expect(landingCopyKey({ online: true })).toBeNull();
  });
});

describe("months", () => {
  it("validates format and a sane range", () => {
    const now = new Date("2026-12-06T00:00:00Z");
    expect(isValidMonth("2026-12", now)).toBe(true);
    expect(isValidMonth("2028-12", now)).toBe(true);
    expect(isValidMonth("2029-01", now)).toBe(false);
    expect(isValidMonth("2023-12", now)).toBe(false);
    expect(isValidMonth("2026-13", now)).toBe(false);
    expect(isValidMonth("2026-1", now)).toBe(false);
    expect(isValidMonth("hackathons", now)).toBe(false);
  });

  it("shifts across year boundaries and labels months", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(monthLabel("2026-12")).toBe("December 2026");
  });

  it("uses Sri Lanka time for month boundaries", () => {
    expect(monthRange("2026-12")).toEqual({
      from: "2026-12-01T00:00:00+05:30",
      to: "2027-01-01T00:00:00+05:30",
    });
    // 20:00Z on 30 Nov is already 1 December in Colombo.
    expect(monthOf("2026-11-30T20:00:00Z")).toBe("2026-12");
    expect(monthOf("2026-12-31T20:00:00Z")).toBe("2027-01");
  });
});

describe("route segments", () => {
  it("reads a month or a type from /events/<segment>", () => {
    expect(filterForSegment("2026-12")).toEqual({ month: "2026-12" });
    expect(filterForSegment("hackathons")).toEqual({ type: "hackathons" });
    expect(filterForSegment("online")).toEqual({ online: true });
    expect(filterForSegment("Hack Athons")).toBeNull();
    expect(filterForSegment("../x")).toBeNull();
  });
});

describe("event facet links (FR-SEO-13)", () => {
  const base = {
    type: "hackathons",
    typeName: "Hackathon",
    subtype: "ctf",
    subtypeName: "CTF",
    topics: [{ slug: "ai-ml", name: "AI / ML" }],
    city: "colombo",
    cityName: "Colombo",
    institutionSlug: "uok",
    institutionName: "University of Kelaniya",
    mode: "in_person" as const,
    startsAt: "2026-12-10T04:00:00Z",
  };

  it("links to type, subtype, topic, city, institution and month pages", () => {
    expect(eventFacetLinks(base).map((l) => l.path)).toEqual([
      "/events/hackathons",
      "/events/hackathons/ctf",
      "/events/topic/ai-ml",
      "/events/in/colombo",
      "/i/uok",
      "/events/2026-12",
    ]);
  });

  it("adds the online page for online and hybrid events and skips missing facets", () => {
    const links = eventFacetLinks({ ...base, mode: "online", city: null, cityName: null, subtype: null, subtypeName: null, institutionSlug: null, institutionName: null });
    expect(links.map((l) => l.path)).toEqual([
      "/events/hackathons",
      "/events/topic/ai-ml",
      "/events/online",
      "/events/2026-12",
    ]);
  });
});

describe("landingPathsForEvent (FR-SEO-14)", () => {
  const base = {
    type: "hackathons",
    subtype: "ctf",
    city: "colombo",
    topics: ["ai-ml", "web"],
    institutionSlug: "uok",
    mode: "in_person" as const,
    startsAt: "2026-12-10T04:00:00Z",
  };

  it("lists every landing page the event appears in", () => {
    expect(landingPathsForEvent(base)).toEqual([
      "/events/hackathons",
      "/events/hackathons/ctf",
      "/events/in/colombo",
      "/events/hackathons/in/colombo",
      "/events/topic/ai-ml",
      "/events/topic/web",
      "/i/uok",
      "/events/2026-12",
      "/events/hackathons/in/colombo/2026-12",
    ]);
  });

  it("adds the online page for hybrid events and skips missing facets", () => {
    expect(
      landingPathsForEvent({ ...base, mode: "online", city: null, subtype: null, institutionSlug: null, topics: [] }),
    ).toEqual(["/events/hackathons", "/events/online", "/events/2026-12"]);
  });
});

describe("neighbourMonths (FR-SEO-9)", () => {
  it("links only neighbouring months that have events", () => {
    expect(neighbourMonths("2026-05", new Set(["2026-06"]))).toEqual({ previous: null, next: "2026-06" });
    expect(neighbourMonths("2026-05", new Set(["2026-04", "2026-06"]))).toEqual({ previous: "2026-04", next: "2026-06" });
  });
  it("links nothing when both neighbours are empty", () => {
    expect(neighbourMonths("2026-05", new Set())).toEqual({ previous: null, next: null });
  });
  it("wraps across year boundaries", () => {
    expect(neighbourMonths("2026-01", new Set(["2025-12"]))).toEqual({ previous: "2025-12", next: null });
  });
});
