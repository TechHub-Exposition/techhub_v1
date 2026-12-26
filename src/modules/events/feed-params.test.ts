import { describe, expect, it } from "vitest";
import { feedHref, parseFeedParams, sriLankaWeekend } from "./feed-params";

describe("Public feed parameters", () => {
  it("keeps a city other than Colombo and a precise timestamp across pages", () => {
    const cursor = { score: 3000002, startsAt: "2026-12-10T00:00:00.123456+05:30", slug: "meetup-20" };
    const href = feedHref({ city: "sri-jayawardenepura-kotte" }, cursor);
    const { searchParams } = new URL(href, "https://example.test");

    expect(parseFeedParams(searchParams)).toEqual({
      filters: { city: "sri-jayawardenepura-kotte" },
      cursor,
    });
  });

  it.each([
    "city=colombo&city=kandy",
    "city=kandy%2Cstatus.eq.pending",
    "afterSlug=meetup-20",
    "score=5",
    "after=2026-12-10T00:00:00Z&afterSlug=meetup-20",
    "score=-1&after=2026-12-10T00:00:00Z&afterSlug=meetup-20",
    "score=0&after=2026-12-10T00:00:00Z&afterSlug=meetup-20%29",
  ])("rejects invalid or repeated feed input (%s)", (query) => {
    expect(parseFeedParams(new URLSearchParams(query))).toBeNull();
  });

  it("round-trips foryou=1 and rejects any other value", () => {
    expect(feedHref({ foryou: "1" })).toBe("/feed?foryou=1");
    expect(parseFeedParams(new URLSearchParams("foryou=1"))).toEqual({ filters: { foryou: "1" } });
    expect(parseFeedParams(new URLSearchParams("foryou=ai-ml"))).toBeNull();
  });

  it("parses following=1 and builds /feed?following=1", () => {
    const href = feedHref({ following: "1" });
    expect(href).toBe("/feed?following=1");
    expect(parseFeedParams(new URLSearchParams("following=1"))).toEqual({
      filters: { following: "1" },
    });
    expect(parseFeedParams(new URLSearchParams("following=2"))).toBeNull();
  });
});

describe("Sri Lanka weekend filtering", () => {
  it("includes the current weekend until Monday 00:00 in Colombo", () => {
    expect(sriLankaWeekend(new Date("2026-12-13T18:29:59Z"))).toEqual({
      start: "2026-12-11T18:30:00.000Z",
      end: "2026-12-13T18:30:00.000Z",
    });
    expect(sriLankaWeekend(new Date("2026-12-13T18:30:00Z"))).toEqual({
      start: "2026-12-18T18:30:00.000Z",
      end: "2026-12-20T18:30:00.000Z",
    });
  });
});
