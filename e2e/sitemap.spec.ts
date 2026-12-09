import { PROD_ORIGIN } from "../src/lib/robots-headers";
import { expect, test } from "./fixtures";

/**
 * FR-SEO-5 (#23): the sitemap index, its child files, and the rule that nothing listed in a landing
 * sitemap is noindex or canonical to another page (FR-SEO-9). Reads the database, so it needs a
 * seeded stack: local with .env.local, or the PR preview.
 */
const LOC = /<loc>([^<]+)<\/loc>/g;
const locsOf = (xml: string) => [...xml.matchAll(LOC)].map((m) => m[1]);

test.describe("sitemaps (FR-SEO-5)", () => {
  test("/sitemap.xml is a sitemap index of child sitemaps", async ({ request }) => {
    const res = await request.get("/sitemap.xml");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("application/xml");
    const xml = await res.text();
    expect(xml).toContain("<sitemapindex");
    const children = locsOf(xml);
    expect(children).toContain(`${PROD_ORIGIN}/sitemaps/pages.xml`);
    for (const child of children) expect(child.startsWith(`${PROD_ORIGIN}/sitemaps/`), child).toBe(true);
  });

  test("every child sitemap is a urlset of production URLs, within the 45,000 cap", async ({ request }) => {
    const index = await (await request.get("/sitemap.xml")).text();
    for (const child of locsOf(index)) {
      const path = new URL(child).pathname; // fetched from the app under test, not from production
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      const xml = await res.text();
      expect(xml, path).toContain("<urlset");
      const urls = locsOf(xml);
      expect(urls.length, path).toBeLessThanOrEqual(45_000);
      for (const url of urls) expect(url.startsWith(`${PROD_ORIGIN}/`), url).toBe(true);
    }
  });

  test("unknown and malformed sitemap names are real 404s", async ({ request }) => {
    for (const path of [
      "/sitemaps/nope.xml",
      "/sitemaps/events-no-such-type.xml",
      "/sitemaps/Bad_Name.xml",
      "/sitemaps/index.txt",
    ]) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
  });

  test("a landing page listed in the sitemap is indexable and canonical to itself", async ({ page, request }) => {
    const res = await request.get("/sitemaps/landing.xml");
    test.skip(res.status() === 404, "No landing page passes the indexing threshold in this data set");
    expect(res.status()).toBe(200);
    const [first] = locsOf(await res.text());
    const path = new URL(first).pathname;

    await page.goto(path);
    // Only the meta tag is checked: non-production builds always send X-Robots-Tag: noindex.
    const robots = page.locator('meta[name="robots"]');
    if (await robots.count()) expect(await robots.first().getAttribute("content")).not.toContain("noindex");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${PROD_ORIGIN}${path}`);
  });
});
