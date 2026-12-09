import { describe, expect, it } from "vitest";
import { PAGES_SITEMAP_NAME, pageSitemapEntries } from "./sitemap-pages";

describe("pageSitemapEntries (FR-SEO-5)", () => {
  it("maps each page to its /p/ URL with its updated_at", () => {
    expect(pageSitemapEntries([{ handle: "gdg_colombo", updatedAt: "2026-12-01T00:00:00Z" }])).toEqual([
      { path: "/p/gdg_colombo", lastModified: "2026-12-01T00:00:00Z" },
    ]);
  });

  it("returns an empty list for no pages", () => {
    expect(pageSitemapEntries([])).toEqual([]);
  });

  it("uses a name the sitemap route accepts", () => {
    expect(PAGES_SITEMAP_NAME).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*\.xml$/);
  });
});
