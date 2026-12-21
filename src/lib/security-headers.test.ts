import { describe, expect, it } from "vitest";
import { baseSecurityHeaders, buildDynamicCsp, buildStaticCsp } from "./security-headers";
import { THEME_INIT_SCRIPT_HASH } from "./theme";

const scriptSrc = (csp: string) =>
  csp
    .split(";")
    .map((d) => d.trim())
    .find((d) => d.startsWith("script-src "));

const connectSrc = (csp: string) =>
  csp
    .split(";")
    .map((d) => d.trim())
    .find((d) => d.startsWith("connect-src "));

/**
 * NFR-PRIV-3 (v0.8.17): no third-party trackers or ad scripts - only self, Supabase, Turnstile and
 * the cookieless Cloudflare Web Analytics beacon.
 */
const ALLOWED_CSP_HOSTS = [
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  "https://challenges.cloudflare.com",
  "https://static.cloudflareinsights.com",
  "https://cloudflareinsights.com",
];
function assertOnlyAllowedHosts(directiveValue: string | undefined) {
  const tokens = (directiveValue ?? "").split(" ").slice(1); // drop the directive name
  for (const token of tokens) {
    if (!token.startsWith("http")) continue; // 'self', 'unsafe-inline', 'nonce-...', etc.
    expect(ALLOWED_CSP_HOSTS).toContain(token);
  }
}

describe("baseSecurityHeaders (SEC-9)", () => {
  it("sets the baseline headers and no CSP (CSP is per route: next.config.ts or middleware)", () => {
    const headers = new Map(baseSecurityHeaders().map((h) => [h.key, h.value]));

    expect(headers.has("Content-Security-Policy-Report-Only")).toBe(false);
    expect(headers.has("Content-Security-Policy")).toBe(false);
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.get("Strict-Transport-Security")).toBe("max-age=63072000; includeSubDomains");
  });
});

describe("buildStaticCsp (SEC-9)", () => {
  it("allows inline scripts for cached pages and keeps frame-ancestors 'none'", () => {
    const csp = buildStaticCsp();

    expect(scriptSrc(csp)).toBe("script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://challenges.cloudflare.com https://static.cloudflareinsights.com");
    expect(csp).not.toContain("nonce-");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it("allows only self, Supabase, Turnstile and Web Analytics in script-src and connect-src (NFR-PRIV-3)", () => {
    const csp = buildStaticCsp();
    assertOnlyAllowedHosts(scriptSrc(csp));
    assertOnlyAllowedHosts(connectSrc(csp));
  });
});

describe("buildDynamicCsp (SEC-9)", () => {
  it("uses the provided nonce in script-src, omits unsafe-inline from script-src, and retains frame-ancestors 'none'", () => {
    const nonce = "test-nonce-123";
    const csp = buildDynamicCsp(nonce);

    expect(scriptSrc(csp)).toBe(`script-src 'self' 'nonce-${nonce}' '${THEME_INIT_SCRIPT_HASH}' 'strict-dynamic' 'wasm-unsafe-eval' https://challenges.cloudflare.com https://static.cloudflareinsights.com`);
    expect(scriptSrc(csp)).not.toContain("'unsafe-inline'");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it("allows only self, Supabase, Turnstile and Web Analytics in script-src and connect-src (NFR-PRIV-3)", () => {
    const csp = buildDynamicCsp("test-nonce-123");
    assertOnlyAllowedHosts(scriptSrc(csp));
    assertOnlyAllowedHosts(connectSrc(csp));
  });
});
