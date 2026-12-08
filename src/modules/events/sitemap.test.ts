import { describe, expect, it } from "vitest";
import {
  buildSitemapIndex,
  buildUrlset,
  chunkEntries,
  escapeXml,
  latestLastModified,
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