import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildTurnstileVerifyRequest, verifyTurnstileToken } from "./turnstile";

describe("buildTurnstileVerifyRequest", () => {
  it("posts the secret and the response token as form fields", () => {
    const req = buildTurnstileVerifyRequest("s3cret", "a-token");
    expect(req.url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(req.init.method).toBe("POST");
    const body = new URLSearchParams(req.init.body);
    expect(body.get("secret")).toBe("s3cret");
    expect(body.get("response")).toBe("a-token");
    expect(body.get("remoteip")).toBeNull();
  });

  it("includes remoteip only when given", () => {
    const req = buildTurnstileVerifyRequest("s3cret", "a-token", "203.0.113.4");
    expect(new URLSearchParams(req.init.body).get("remoteip")).toBe("203.0.113.4");
  });
});

describe("verifyTurnstileToken (FR-SUB-4)", () => {
  const originalSecret = process.env.TURNSTILE_SECRET;

  beforeEach(() => {
    process.env.TURNSTILE_SECRET = "s3cret";
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    process.env.TURNSTILE_SECRET = originalSecret;
    vi.unstubAllGlobals();
  });

  it("returns true when Cloudflare reports success", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ success: true }) } as Response);
    await expect(verifyTurnstileToken("good-token")).resolves.toBe(true);
  });

  it("returns false when Cloudflare reports failure", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ success: false }) } as Response);
    await expect(verifyTurnstileToken("bad-token")).resolves.toBe(false);
  });

  it("fails closed on a non-ok response", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, json: async () => ({}) } as Response);
    await expect(verifyTurnstileToken("some-token")).resolves.toBe(false);
  });

  it("fails closed when the network call throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockRejectedValue(new Error("network down"));
    await expect(verifyTurnstileToken("some-token")).resolves.toBe(false);
  });

  it("fails closed when the secret is not configured, without calling fetch", async () => {
    delete process.env.TURNSTILE_SECRET;
    await expect(verifyTurnstileToken("some-token")).resolves.toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("fails closed on an empty token, without calling fetch", async () => {
    await expect(verifyTurnstileToken("")).resolves.toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
});
