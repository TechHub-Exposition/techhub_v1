import { expect, test } from "./fixtures";

/**
 * FR-SEO-8, FR-SEO-9, FR-SEO-13: landing pages are real server-rendered pages for admin-managed
 * facet values only, thin ones are noindex, and events link to the landing pages they belong to.
 * Plain HTTP, no JavaScript, like a crawler's first pass.
 */
const CANONICAL_HOST = "https://techhub.exposition.lk";

test.describe("landing pages", () => {
  test("unknown facet values are 404, never an empty page", async ({ request }) => {
    for (const path of [
      "/events/hackathons/in/atlantis",
      "/events/in/atlantis",
      "/events/topic/not-a-topic",
      "/i/not-an-institution",
      "/events/not-a-type",
      "/events/2026-13",
      "/events/hackathons/in", // `in` is a path word, not a subtype
    ]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(404);
    }
  });

  test("the online page renders an H1 and an events list", async ({ request }) => {
    const res = await request.get("/events/online");
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html).toMatch(/<h1[^>]*>Online tech events<\/h1>/);
    expect(html).toContain("Upcoming events");
    expect(html).toContain(`<link rel="canonical" href="${CANONICAL_HOST}/events/online"`);
  });

  test("every facet chip on an event page leads to a working landing page", async ({ request }) => {
    // Each chip is a different route, and `next dev` compiles every one on first hit.
    test.setTimeout(120_000);
    const home = await (await request.get("/")).text();
    const slug = home.match(/href="\/e\/([a-z0-9-]+)"/)?.[1];
    test.skip(!slug, "no published events to inspect on this environment");

    const event = await (await request.get(`/e/${slug}`)).text();
    const nav = event.match(/aria-label="More events like this"[\s\S]*?<\/nav>/)?.[0] ?? "";
    const chips = [...new Set([...nav.matchAll(/href="([^"]+)"/g)].map((m) => m[1]))];
    expect(chips.length, "event page should link to its type and month at least").toBeGreaterThanOrEqual(2);

    for (const path of chips) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      const html = await res.text();
      expect(html, path).toMatch(/<h1[^>]*>[^<]+<\/h1>/);
      expect(html, path).toMatch(/<link rel="canonical" href="https:\/\/techhub\.exposition\.lk\//);
      // FR-SEO-9: thin pages are `noindex, follow`; they must never be `nofollow`.
      const robots = html.match(/<meta name="robots" content="([^"]+)"/)?.[1] ?? "";
      expect(robots, path).not.toContain("nofollow");
    }
  });

  test("non-canonical landing URLs 301 to the canonical form", async ({ request }) => {
    const res = await request.get("/events/Online/?utm_source=x", { maxRedirects: 0 });
    expect(res.status()).toBe(301);
    expect(res.headers()["location"]).toBe("/events/online");
  });
});
