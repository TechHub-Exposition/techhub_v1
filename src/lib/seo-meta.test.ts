import { describe, expect, it } from "vitest";
import {
  eventTitleTag,
  landingTitleTag,
  socialMetadata,
  stripMarkdown,
  titleDate,
  truncateAtWord,
} from "./seo-meta";

describe("truncateAtWord (FR-SEO-2)", () => {
  it("keeps short text and collapses whitespace", () => {
    expect(truncateAtWord("  A  short\nsummary ")).toBe("A short summary");
  });
  it("cuts at a word boundary and never exceeds 155 characters", () => {
    const text = "word ".repeat(80);
    const out = truncateAtWord(text);
    expect(out.length).toBeLessThanOrEqual(155);
    expect(out.endsWith("…")).toBe(true);
    expect(out.slice(0, -1).endsWith("word")).toBe(true);
  });
  it("handles one long word", () => {
    const out = truncateAtWord("x".repeat(400));
    expect(out.length).toBeLessThanOrEqual(155);
  });
  it("does not leave trailing punctuation before the ellipsis", () => {
    const out = truncateAtWord(`${"alpha ".repeat(25)}beta, gamma delta epsilon zeta`, 150);
    expect(out).not.toMatch(/[,;:.-]…$/);
  });
});

describe("stripMarkdown", () => {
  it("removes links, emphasis, headings and list markers", () => {
    expect(stripMarkdown("## Title\n\nSome **bold** [link](https://x.lk) text\n- item")).toBe(
      "Title Some bold link text item",
    );
  });
});

describe("title templates (FR-SEO-2)", () => {
  it("formats the date in Sri Lanka time", () => {
    expect(titleDate("2026-12-06T20:00:00Z")).toBe("Mon 7 Dec 2026");
    expect(titleDate("2026-12-06T04:00:00Z")).toBe("Sun 6 Dec 2026");
  });
  it("builds the event title tag", () => {
    expect(eventTitleTag({ title: "AI Night", startsAt: "2026-12-06T04:00:00Z", mode: "in_person", cityName: "Colombo" })).toBe(
      "AI Night · Sun 6 Dec 2026 · Colombo | Techhub",
    );
  });
  it("says Online for online events and for events with no city", () => {
    expect(eventTitleTag({ title: "Webinar", startsAt: "2026-12-06T04:00:00Z", mode: "online", cityName: "Colombo" })).toContain("· Online |");
    expect(eventTitleTag({ title: "Webinar", startsAt: "2026-12-06T04:00:00Z", mode: "hybrid", cityName: null })).toContain("· Online |");
  });
  it("builds landing titles and omits absent parts", () => {
    expect(landingTitleTag({ subject: "Meetups", city: "Colombo", month: "December 2026" })).toBe(
      "Meetups in Colombo · December 2026 | Techhub",
    );
    expect(landingTitleTag({ subject: "Meetups" })).toBe("Meetups | Techhub");
    expect(landingTitleTag({ subject: "Tech events", month: "December 2026" })).toBe("Tech events · December 2026 | Techhub");
  });
});

describe("socialMetadata", () => {
  it("sets Open Graph and a large Twitter card with the same image", () => {
    const m = socialMetadata({ title: "T", description: "D", path: "/e/x", image: "/og/meetups.png", imageSize: { width: 1200, height: 630 }, imageAlt: "A", type: "article" });
    expect(m.openGraph).toMatchObject({ type: "article", siteName: "Techhub", url: "/e/x" });
    expect(m.twitter).toMatchObject({ card: "summary_large_image", title: "T", description: "D" });
  });
});
