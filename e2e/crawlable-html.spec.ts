import { expect, test } from "./fixtures";

/**
 * FR-SEO-1, -6, -7, -16, NFR-SEO-2: what a crawler sees without running any JavaScript. Uses plain
 * HTTP requests (no browser), so anything missing here is missing for Googlebot's first pass too.
 */

const NO_REDIRECT = { maxRedirects: 0 } as const;

test.describe("crawlable HTML, no JS", () => {
  let slug: string;

  test.beforeAll(async ({ request }) => {
    const home = await (await request.get("/")).text();
    const match = home.match(/href="\/e\/([a-z0-9-]+)"/);
    test.skip(!match, "no published events to inspect on this environment");
    slug = match![1];
  });

  test("event page has its content, a canonical and no hreflang in the initial HTML", async ({ request }) => {
    const res = await request.get(`/e/${slug}`);
    expect(res.status()).toBe(200);
    const html = await res.text();

    expect(html).toMatch(/<html[^>]*\blang="en"/);
    expect(html).not.toMatch(/hreflang/i);
    expect(html).toMatch(/<h1[^>]*>[^<]+<\/h1>/);
    expect(html).toContain(`<link rel="canonical" href="https://techhub.exposition.lk/e/${slug}"`);
    // Nothing indexable may sit behind a login gate (FR-SEO-1).
    expect(html).not.toMatch(/log in to (see|view)/i);
  });

  test("robots.txt allows public routes, blocks private ones and names the sitemap", async ({ request }) => {
    const res = await request.get("/robots.txt");
    expect(res.status()).toBe(200);
    const body = await res.text();
    for (const path of ["/admin", "/me", "/submit", "/api", "/search"]) {
      expect(body).toContain(`Disallow: ${path}`);
    }
    expect(body).toContain("Sitemap: https://techhub.exposition.lk/sitemap.xml");
  });

  test("non-canonical URLs 301 to the canonical form", async ({ request, baseURL }) => {
    const cases: [string, string][] = [
      [`/E/${slug.toUpperCase()}/`, `/e/${slug}`],
      [`/e/${slug}/`, `/e/${slug}`],
      [`/e/${slug}?utm_source=x&fbclid=1`, `/e/${slug}`],
    ];
    for (const [from, to] of cases) {
      const res = await request.get(from, NO_REDIRECT);
      expect(res.status(), from).toBe(301);
      const location = new URL(res.headers()["location"] ?? "", baseURL);
      expect(location.pathname + location.search, from).toBe(to);
    }
  });

  test("an unknown event slug is a real 404, not a soft 404", async ({ request }) => {
    const res = await request.get("/e/this-event-never-existed-2000-01-01");
    expect(res.status()).toBe(404);
  });
});
