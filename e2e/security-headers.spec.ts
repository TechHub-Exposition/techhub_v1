import { expect, test } from "./fixtures";

/**
 * SEC-9: every response carries exactly one CSP header. Cached routes get the static policy from
 * next.config.ts; session routes in src/middleware.ts's matcher get a per-request nonce policy.
 * This catches drift between next.config.ts's STATIC_CSP_SOURCE and the middleware matcher, which
 * would give a route two CSPs or none.
 */
const CSP = "content-security-policy-report-only";

const cases: { path: string; policy: "static" | "nonce" }[] = [
  { path: "/", policy: "static" },
  { path: "/this-route-does-not-exist", policy: "static" },
  { path: "/me-not-a-session-route", policy: "static" },
  { path: "/e/this-event-does-not-exist", policy: "static" },
  { path: "/me", policy: "nonce" },
  { path: "/submit", policy: "nonce" },
  { path: "/admin", policy: "nonce" },
  { path: "/auth/callback", policy: "nonce" },
];

for (const { path, policy } of cases) {
  test(`${path} has exactly one ${policy} CSP`, async ({ request }) => {
    const response = await request.get(path, { maxRedirects: 0 });
    const csps = response
      .headersArray()
      .filter((h) => h.name.toLowerCase() === CSP || h.name.toLowerCase() === "content-security-policy");

    expect(csps, `CSP headers on ${path}`).toHaveLength(1);
    const value = csps[0].value;
    expect(value).toContain("frame-ancestors 'none'");
    expect(value).toContain("report-uri /api/csp-report; report-to csp");
    expect(response.headers()["reporting-endpoints"]).toBe('csp="/api/csp-report"');
    if (policy === "nonce") {
      // The theme script in <head> is allowed by hash (src/lib/theme.ts).
      expect(value).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'sha256-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
      expect(value).not.toContain("'unsafe-inline' https://challenges");
    } else {
      expect(value).toContain("script-src 'self' 'unsafe-inline'");
      expect(value).not.toContain("nonce-");
    }
  });
}

test("the nonce changes on every request", async ({ request }) => {
  const nonceOf = async () => {
    const response = await request.get("/me", { maxRedirects: 0 });
    return response.headers()[CSP]?.match(/'nonce-([^']+)'/)?.[1];
  };
  const [a, b] = [await nonceOf(), await nonceOf()];
  expect(a).toBeTruthy();
  expect(a).not.toBe(b);
});

// An unknown URL on a session route must not fall back to the prerendered 404: its scripts have no
// nonce, so an enforced policy would block every one of them.
for (const path of ["/me/nope", "/submit/nope", "/auth/nope"]) {
  test(`${path} is a 404 whose scripts carry the nonce`, async ({ request }) => {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(404);
    const nonce = response.headers()[CSP]?.match(/'nonce-([^']+)'/)?.[1];
    const scripts = (await response.text()).match(/<script[^>]*\ssrc=[^>]*>/g) ?? [];
    expect(scripts.length).toBeGreaterThan(0);
    expect(scripts.filter((tag) => !tag.includes(`nonce="${nonce}"`))).toEqual([]);
  });
}

test("the violation report endpoint accepts reports and refuses anything else", async ({ request }) => {
  const send = (contentType: string, data: string) =>
    request.post("/api/csp-report", { headers: { "content-type": contentType }, data });
  const report = JSON.stringify({ "csp-report": { "effective-directive": "img-src", "blocked-uri": "https://e2e.example/x.png" } });
  const accepted = await send("application/csp-report", report);
  expect(accepted.status()).toBe(204);
  expect(await accepted.text()).toBe("");
  expect((await send("text/plain", report)).status()).toBe(415);
  expect((await send("application/csp-report", "{")).status()).toBe(400);
  expect((await send("application/csp-report", `"${"x".repeat(20_000)}"`)).status()).toBe(413);
});
