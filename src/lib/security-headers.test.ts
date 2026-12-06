import { describe, expect, it } from "vitest";
import { baseSecurityHeaders, buildDynamicCsp, buildStaticCsp } from "./security-headers";

const scriptSrc = (csp: string) =>
  csp
    .split(";")
    .map((d) => d.trim())
    .find((d) => d.startsWith("script-src "));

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

    expect(scriptSrc(csp)).toBe("script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com");
    expect(csp).not.toContain("nonce-");
    expect(csp).toContain("frame-ancestors 'none'");
  });
});

describe("buildDynamicCsp (SEC-9)", () => {
  it("uses the provided nonce in script-src, omits unsafe-inline from script-src, and retains frame-ancestors 'none'", () => {
    const nonce = "test-nonce-123";
    const csp = buildDynamicCsp(nonce);

    expect(scriptSrc(csp)).toBe(`script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://challenges.cloudflare.com`);
    expect(scriptSrc(csp)).not.toContain("'unsafe-inline'");
    expect(csp).toContain("frame-ancestors 'none'");
  });
});
