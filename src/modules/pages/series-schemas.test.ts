import { describe, expect, it } from "vitest";
import { saveSeriesEditionSchema } from "./series-schemas";

const base = {
  pageId: "20000000-0000-4000-8000-000000000001",
  year: 2025,
  title: "HackX 2025",
  stats: [],
};

describe("saveSeriesEditionSchema (FR-SER-3)", () => {
  it("accepts a minimal entry and empty optional fields", () => {
    const parsed = saveSeriesEditionSchema.safeParse({ ...base, story: "", recapUrl: "", eventId: "", heldOn: "", coverPath: "" });
    expect(parsed.success).toBe(true);
  });

  it("caps stats at 4 and their label and value lengths", () => {
    const stat = { label: "Teams", value: "120" };
    expect(saveSeriesEditionSchema.safeParse({ ...base, stats: [stat, stat, stat, stat] }).success).toBe(true);
    expect(saveSeriesEditionSchema.safeParse({ ...base, stats: [stat, stat, stat, stat, stat] }).success).toBe(false);
    expect(saveSeriesEditionSchema.safeParse({ ...base, stats: [{ label: "x".repeat(21), value: "1" }] }).success).toBe(false);
    expect(saveSeriesEditionSchema.safeParse({ ...base, stats: [{ label: "Teams", value: "1".repeat(13) }] }).success).toBe(false);
  });

  it("allows only https links", () => {
    expect(saveSeriesEditionSchema.safeParse({ ...base, recapUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(saveSeriesEditionSchema.safeParse({ ...base, photoAlbumUrl: "http://example.com" }).success).toBe(false);
    expect(saveSeriesEditionSchema.safeParse({ ...base, recapUrl: "https://example.com/recap" }).success).toBe(true);
  });

  it("only takes covers from the event-covers bucket", () => {
    const uid = "10000000-0000-4000-8000-000000000002";
    const file = "30000000-0000-4000-8000-000000000001";
    expect(saveSeriesEditionSchema.safeParse({ ...base, coverPath: `event-covers/${uid}/${file}.webp` }).success).toBe(true);
    expect(saveSeriesEditionSchema.safeParse({ ...base, coverPath: `page-logos/${uid}/${file}.webp` }).success).toBe(false);
  });

  it("rejects out-of-range years and long titles", () => {
    expect(saveSeriesEditionSchema.safeParse({ ...base, year: 1989 }).success).toBe(false);
    expect(saveSeriesEditionSchema.safeParse({ ...base, title: "x".repeat(81) }).success).toBe(false);
  });
});
