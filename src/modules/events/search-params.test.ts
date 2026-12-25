import { describe, expect, it } from "vitest";
import { eventSearchHref, parseEventSearch, searchDateRange, searchLandingHref, showHeldMatches } from "./search-params";

const parse = (params: Record<string, string>) => parseEventSearch(params).data!;
const monday = new Date("2026-12-06T18:30:00Z");

describe("public event search query strings", () => {
  it("round-trips every filter and the complete pagination cursor", () => {
    const params = {
      q: "Flutter & Dart", type: "workshops", subtype: "hands-on", topic: "mobile", city: "malabe",
      institution: "sliit", mode: "in_person", date: "custom", from: "2026-12-01", to: "2026-12-31",
      price: "free", past: "1", after: "2026-12-04T12:00:00.123456+05:30", afterId: "30000000-0000-4000-8000-000000000001",
    };
    const url = new URL(eventSearchHref(parse(params)), "https://techhub.example");
    expect(url.pathname).toBe("/search");
    expect(Object.fromEntries(url.searchParams)).toEqual(params);
  });

  it("accepts blank controls and rejects malformed or ambiguous searches", () => {
    expect(eventSearchHref(parse({ q: "  ", type: "", mode: "", date: "", from: "", to: "" }))).toBe("/search");
    for (const params of [
      { city: ["colombo", "kandy"] }, { mode: "unknown" }, { subtype: "hands-on" }, { q: "x".repeat(201) },
      { date: "custom", from: "2026-12-01" }, { date: "custom", from: "2026-12-10", to: "2026-12-09" },
      { date: "custom", from: "2026-02-29", to: "2026-03-01" }, { after: "2026-12-07T12:30:00Z" },
    ]) expect(parseEventSearch(params).success).toBe(false);
  });

  it("maps only matching combinations to landing routes", () => {
    const href = (params: Record<string, string>) => searchLandingHref(parse(params), monday);
    expect(href({ institution: "sliit" })).toBe("/i/sliit");
    expect(href({ mode: "online" })).toBe("/events/online");
    expect(href({ mode: "in_person" })).toBeNull();
    expect(href({ type: "workshops", subtype: "hands-on" })).toBe("/events/workshops/hands-on");
    expect(href({ type: "workshops", city: "malabe", date: "month" })).toBe("/events/workshops/in/malabe/2026-12");
    expect(href({ date: "custom", from: "2026-12-01", to: "2026-12-31" })).toBe("/events/2026-12");
    expect(href({ date: "today" })).toBeNull();
    expect(href({ city: "malabe", q: "Dart" })).toBeNull();
    expect(href({ city: "malabe", price: "free" })).toBeNull();
  });
});

describe("Sri Lanka calendar windows", () => {
  it.each([
    ["today", "2026-12-07", "2026-12-08"],
    ["weekend", "2026-12-12", "2026-12-14"],
    ["week", "2026-12-07", "2026-12-14"],
    ["month", "2026-12-01", "2027-01-01"],
  ])("maps %s to local midnight with an exclusive upper bound", (date, from, to) => {
    expect(searchDateRange(parse({ date }), monday)).toEqual({ from: `${from}T00:00:00+05:30`, to: `${to}T00:00:00+05:30` });
  });

  it("keeps Sunday in this weekend and includes the entire last custom day", () => {
    const sunday = new Date("2026-12-13T18:29:59.999Z");
    expect(searchDateRange(parse({ date: "weekend" }), sunday)).toEqual(searchDateRange(parse({ date: "weekend" }), monday));
    expect(searchDateRange(parse({ date: "custom", from: "2028-02-29", to: "2028-02-29" }), sunday)).toEqual({
      from: "2028-02-29T00:00:00+05:30", to: "2028-03-01T00:00:00+05:30",
    });
    expect(searchDateRange(parse({}), sunday)).toEqual({ from: sunday.toISOString() });
    expect(searchDateRange(parse({ past: "1" }), sunday)).toEqual({ from: "-infinity" });
  });
});

describe("recently held matches", () => {
  it("joins only the first page of a search without its own past window", () => {
    expect(showHeldMatches(parse({}))).toBe(true);
    expect(showHeldMatches(parse({ q: "hack", type: "hackathons", price: "free" }))).toBe(true);
    expect(showHeldMatches(parse({ past: "1" }))).toBe(false);
    expect(showHeldMatches(parse({ date: "month" }))).toBe(false);
    expect(showHeldMatches(parse({ after: "2026-12-07T12:30:00Z", afterId: "30000000-0000-4000-8000-000000000001" }))).toBe(false);
  });
});
