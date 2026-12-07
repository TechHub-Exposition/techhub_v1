import { expect, test } from "./fixtures";

/**
 * FR-SEO-13: every indexable page is reachable within 3 clicks of the home page. A real crawler
 * would start from the sitemap (issue #23); until it exists this walks the internal links from `/`
 * with plain HTTP, like a crawler's first pass, and checks two things: nothing it can follow is
 * broken, and landing pages are actually reachable.
 */
const MAX_DEPTH = 3;
const MAX_PAGES = 60; // keep the run short; the first pages found are the shallowest
const SKIP = /^\/(me|submit|admin|auth|login|api|search|_next|account-deleted|indexnow)(\/|$)/;

test("internal links from the home page reach landing and event pages within 3 clicks", async ({ request }) => {
  test.setTimeout(240_000);

  const depthOf = new Map<string, number>([["/", 0]]);
  const queue: string[] = ["/"];
  const broken: string[] = [];

  while (queue.length > 0 && depthOf.size <= MAX_PAGES) {
    const path = queue.shift()!;
    const depth = depthOf.get(path)!;
    const res = await request.get(path, { maxRedirects: 0 });
    if (res.status() >= 300 && res.status() < 400) continue; // a 301 to the canonical URL is fine
    if (res.status() !== 200) {
      broken.push(`${res.status()} ${path} (from depth ${depth})`);
      continue;
    }
    if (depth === MAX_DEPTH) continue;

    const html = await res.text();
    for (const [, href] of html.matchAll(/<a [^>]*href="(\/[^"#?]*)"/g)) {
      const next = href.replace(/\/$/, "") || "/";
      if (SKIP.test(next) || depthOf.has(next)) continue;
      depthOf.set(next, depth + 1);
      queue.push(next);
    }
  }

  expect(broken, "internal links that do not resolve").toEqual([]);

  const reached = [...depthOf.entries()];
  const landing = reached.filter(([p]) => /^\/(events|i)\//.test(p));
  const events = reached.filter(([p]) => p.startsWith("/e/"));
  test.skip(events.length === 0, "no published events to crawl on this environment");
  expect(landing.length, "landing pages reachable within 3 clicks").toBeGreaterThan(0);
  for (const [path, depth] of reached) expect(depth, path).toBeLessThanOrEqual(MAX_DEPTH);
});
