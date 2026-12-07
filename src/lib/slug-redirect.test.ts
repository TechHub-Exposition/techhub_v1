import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isRedirectablePath, isSafeRedirectTarget, lookupSlugRedirect } from "./slug-redirect";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_" + "x".repeat(24));
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "1x00000000000000000000AA");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const respond = (body: unknown, ok = true) =>
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok, json: async () => body }));

describe("page handle redirects (FR-SEO-7)", () => {
  it("only looks up /p/<handle> paths", () => {
    expect(isRedirectablePath("/p/old_handle")).toBe(true);
    expect(isRedirectablePath("/p/ab")).toBe(false);
    expect(isRedirectablePath("/p/old/extra")).toBe(false);
    expect(isRedirectablePath("/e/some-event")).toBe(false);
    expect(isRedirectablePath("/p/Upper")).toBe(false);
  });

  it("returns the new path for a moved page", async () => {
    respond([{ new_path: "/p/new_handle" }]);
    await expect(lookupSlugRedirect("/p/old_handle")).resolves.toBe("/p/new_handle");
    const url = vi.mocked(fetch).mock.calls[0][0] as string;
    expect(url).toContain("old_path=eq.%2Fp%2Fold_handle");
  });

  it("returns null when the page has not moved", async () => {
    respond([]);
    await expect(lookupSlugRedirect("/p/stays_put")).resolves.toBeNull();
  });

  it("never blocks the page when the lookup fails", async () => {
    respond([], false);
    await expect(lookupSlugRedirect("/p/old_handle")).resolves.toBeNull();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network")));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(lookupSlugRedirect("/p/old_handle")).resolves.toBeNull();
  });

  it("refuses off-site or malformed targets", async () => {
    for (const bad of ["//evil.com", "https://evil.com/p/x", "/p/x?y=1", "javascript:alert(1)", 42, null]) {
      expect(isSafeRedirectTarget(bad), String(bad)).toBe(false);
    }
    respond([{ new_path: "//evil.com" }]);
    await expect(lookupSlugRedirect("/p/old_handle")).resolves.toBeNull();
  });

  it("skips the network for paths it does not handle", async () => {
    respond([{ new_path: "/p/x_y_z" }]);
    await expect(lookupSlugRedirect("/e/an-event")).resolves.toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});
