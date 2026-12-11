import { describe, expect, it } from "vitest";
import {
  buildSitemapIndex,
  buildUrlset,
  chunkEntries,
  escapeXml,
  eventSitemapFiles,
  latestLastModified,
  sitemapIndexEntries,
} from "./sitemap";

describe("escapeXml", () => {
  it("escapes the five XML characters", () => {
    expect(escapeXml(`a&b<c>"d'`)).toBe("a&amp;b&lt;c&gt;&quot;d&apos;");
  });
});

describe("buildUrlset", () => {
  it("lists absolute URLs with a UTC lastmod", () => {
    const xml = buildUrlset([{ path: "/e/ai-night-2026-12-10", lastModified: "2026-12-08T16:00:00+05:30" }]);
    expect(xml).toContain("<loc>https://techhub.exposition.lk/e/ai-night-2026-12-10</loc>");
    expect(xml).toContain("<lastmod>2026-12-08T10:30:00.000Z</lastmod>");
  });

  it("omits lastmod when it is missing or invalid", () => {
    const xml = buildUrlset([{ path: "/a" }, { path: "/b", lastModified: "nonsense" }]);
    expect(xml).not.toContain("<lastmod>");
  });

  it("escapes & in URLs so the XML stays valid", () => {
    expect(buildUrlset([{ path: "/x?a=1&b=2" }])).toContain("a=1&amp;b=2");
  });
});

describe("buildSitemapIndex", () => {
  it("lists child sitemaps", () => {
    const xml = buildSitemapIndex([{ path: "/sitemaps/events-meetups.xml" }]);
    expect(xml).toContain("<sitemapindex");
    expect(xml).toContain("<loc>https://techhub.exposition.lk/sitemaps/events-meetups.xml</loc>");
  });
});

describe("latestLastModified", () => {
  it("picks the newest valid date", () => {
    expect(
      latestLastModified([
        { path: "/a", lastModified: "2026-12-01T00:00:00Z" },
        { path: "/b", lastModified: "2026-12-05T00:00:00Z" },
        { path: "/c", lastModified: "bad" },
      ]),
    ).toBe("2026-12-05T00:00:00.000Z");
  });

  it("returns null when there is no valid date", () => {
    expect(latestLastModified([{ path: "/a" }])).toBeNull();
  });
});

describe("chunkEntries", () => {
  it("splits 100,000 items into 45,000 + 45,000 + 10,000", () => {
    const sizes = chunkEntries(Array.from({ length: 100_000 }, (_, i) => i)).map((c) => c.length);
    expect(sizes).toEqual([45_000, 45_000, 10_000]);
  });

  it("gives no pages for an empty list", () => {
    expect(chunkEntries([])).toEqual([]);
  });
});

const rows = [
  { slug: "b-2026-12-12", type: "workshops", updatedAt: "2026-12-02T00:00:00Z" },
  { slug: "a-2026-12-10", type: "meetups", updatedAt: "2026-12-05T00:00:00Z" },
  { slug: "c-2026-12-11", type: "meetups", updatedAt: "2026-12-08T00:00:00Z" },
];

describe("eventSitemapFiles", () => {
  it("makes one file per type with event URLs", () => {
    const files = eventSitemapFiles(rows);
    expect(files.map((f) => f.name)).toEqual(["events-meetups.xml", "events-workshops.xml"]);
    expect(files[0].entries.map((e) => e.path)).toEqual(["/e/a-2026-12-10", "/e/c-2026-12-11"]);
  });

  it("starts a second file after 45,000 events", () => {
    const many = Array.from({ length: 45_001 }, (_, i) => ({
      slug: `e-${String(i).padStart(6, "0")}`,
      type: "meetups",
      updatedAt: "2026-12-01T00:00:00Z",
    }));
    expect(eventSitemapFiles(many).map((f) => f.name)).toEqual([
      "events-meetups.xml",
      "events-meetups-2.xml",
    ]);
  });

  it("gives no files when there are no events", () => {
    expect(eventSitemapFiles([])).toEqual([]);
  });
});

describe("sitemapIndexEntries", () => {
  it("points at /sitemaps/<name> and uses each file's newest date", () => {
    const index = sitemapIndexEntries(eventSitemapFiles(rows));
    expect(index).toEqual([
      { path: "/sitemaps/events-meetups.xml", lastModified: "2026-12-08T00:00:00.000Z" },
      { path: "/sitemaps/events-workshops.xml", lastModified: "2026-12-02T00:00:00.000Z" },
    ]);
  });
});

describe("sitemap images (FR-SEO-19)", () => {
  it("lists a cover as image:image and declares the namespace", () => {
    const xml = buildUrlset([
      { path: "/e/a", lastModified: "2026-12-01T00:00:00Z", imageUrl: "https://x.supabase.co/storage/v1/object/public/event-covers/a.webp?x=1&y=2" },
    ]);
    expect(xml).toContain('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"');
    expect(xml).toContain("<image:image><image:loc>https://x.supabase.co/storage/v1/object/public/event-covers/a.webp?x=1&amp;y=2</image:loc></image:image>");
  });
  it("leaves out missing and non-https image URLs", () => {
    const xml = buildUrlset([{ path: "/e/a" }, { path: "/e/b", imageUrl: "javascript:alert(1)" }, { path: "/e/c", imageUrl: null }]);
    expect(xml).not.toContain("image:loc");
  });
  it("carries the image through the event sitemap files", () => {
    const [file] = eventSitemapFiles([{ slug: "a", type: "meetups", updatedAt: "2026-12-01T00:00:00Z", imageUrl: "https://x.co/a.webp" }]);
    expect(file.entries[0].imageUrl).toBe("https://x.co/a.webp");
  });
});
