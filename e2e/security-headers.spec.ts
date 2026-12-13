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
