import { describe, expect, it } from "vitest";
import { buildDynamicCsp, securityHeaders } from "./security-headers";

describe("securityHeaders (SEC-9)", () => {
  it("includes static Report-Only CSP with unsafe-inline and frame-ancestors 'none', plus baseline headers", () => {
    const headers = new Map(securityHeaders().map((h) => [h.key, h.value]));

    const csp = headers.get("Content-Security-Policy-Report-Only");
    expect(csp).toBeDefined();
    expect(csp).toContain("script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com");
    expect(csp).toContain("frame-ancestors 'none'");

    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.get("Strict-Transport-Security")).toBe("max-age=63072000; includeSubDomains");
  });
});

describe("buildDynamicCsp (SEC-9)", () => {
  it("uses the provided nonce in script-src, omits unsafe-inline from script-src, and retains frame-ancestors 'none'", () => {
    const nonce = "test-nonce-123";
    const csp = buildDynamicCsp(nonce);

    const scriptSrc = csp.split(";").map((d) => d.trim()).find((d) => d.startsWith("script-src "));
    expect(scriptSrc).toBe(`script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://challenges.cloudflare.com`);
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(csp).toContain("frame-ancestors 'none'");
  });
});
