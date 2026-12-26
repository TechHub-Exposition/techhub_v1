import { describe, expect, it } from "vitest";
import { rankSimilarEvents, type SimilarCandidate } from "./similar-events";

const event = { slug: "ctf-2026", type: "hackathons", subtype: "ctf", city: "colombo", hostPageId: "host-1" };
const candidate = (slug: string, day: number, over: Partial<SimilarCandidate> = {}): SimilarCandidate => ({
  slug, type: "meetups", subtype: null, city: "kandy", hostPageId: "host-2",
  startsAt: `2027-01-${String(day).padStart(2, "0")}T04:00:00Z`, ...over,
});

describe("rankSimilarEvents (FR-SEO-10)", () => {
  it("puts same subtype first, then type, then city, then host, whatever the dates", () => {
    const ranked = rankSimilarEvents(event, [
      candidate("host", 1, { hostPageId: "host-1" }),
      candidate("city", 2, { city: "colombo" }),
      candidate("type", 3, { type: "hackathons", subtype: "datathon" }),
      candidate("subtype", 4, { type: "hackathons", subtype: "ctf" }),
      candidate("unrelated", 1),
    ]);
    expect(ranked.map((e) => e.slug)).toEqual(["subtype", "type", "city", "host"]);
  });

  it("sorts by date within a group, leaves out the event itself and stops at six", () => {
    const same = { type: "hackathons", subtype: "ctf" };
    const ranked = rankSimilarEvents(event, [
      candidate("ctf-2026", 1, same),
      ...[9, 8, 7, 6, 5, 4, 3].map((day) => candidate(`day-${day}`, day, same)),
    ]);
    expect(ranked.map((e) => e.slug)).toEqual(["day-3", "day-4", "day-5", "day-6", "day-7", "day-8"]);
  });

  it("does not match on a missing subtype, city or host", () => {
    const bare = { slug: "x", type: "meetups", subtype: null, city: null, hostPageId: null };
    const ranked = rankSimilarEvents(bare, [
      candidate("other-type", 1, { type: "webinars", city: null, hostPageId: null }),
      candidate("later", 3),
      candidate("sooner", 2, { subtype: "talk" }),
    ]);
    expect(ranked.map((e) => e.slug)).toEqual(["sooner", "later"]);
  });
});
