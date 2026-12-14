import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { PREVIEW_COOKIE, comingSoonGate, isOpenPath, previewToken } from "./coming-soon";

const KEY = "k".repeat(32);
const ORIGIN = "https://techhub.exposition.lk";

function req(path: string, cookie?: string): NextRequest {
  return new NextRequest(`${ORIGIN}${path}`, cookie ? { headers: { cookie } } : undefined);
}

async function isGatePage(res: Response | null): Promise<boolean> {
  return res !== null && res.status === 200 && (await res.text()).includes("coming soon");
}

describe("comingSoonGate", () => {
  it("is off when COMING_SOON_KEY is unset or empty", async () => {
    expect(await comingSoonGate(req("/"), undefined)).toBeNull();
    expect(await comingSoonGate(req("/"), "")).toBeNull();
  });

  it("serves the gate page, noindex and uncached, to visitors without the cookie", async () => {
    for (const path of ["/", "/e/some-event", "/login", "/auth/callback?code=x", "/sitemap.xml", "/api/feed"]) {
      const res = await comingSoonGate(req(path), KEY);
      expect(await isGatePage(res), path).toBe(true);
      expect(res!.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
      expect(res!.headers.get("Cache-Control")).toBe("private, no-store");
    }
  });

  it("lets robots.txt, revalidation, the IndexNow key file and static images through", async () => {
    for (const path of ["/robots.txt", "/api/revalidate", "/abcdef1234567890.txt", "/images/x.webp", "/og/default.png"]) {
      expect(isOpenPath(path), path).toBe(true);
      expect(await comingSoonGate(req(path), KEY), path).toBeNull();
    }
    expect(isOpenPath("/api/feed")).toBe(false);
    expect(isOpenPath("/robots.txt/x")).toBe(false);
  });

  it("unlocks with the right key: sets an httpOnly cookie and 303s to a clean URL", async () => {
    const res = await comingSoonGate(req(`/preview?key=${KEY}&next=/e/abc`), KEY);
    expect(res!.status).toBe(303);
    expect(res!.headers.get("location")).toBe(`${ORIGIN}/e/abc`);
    const cookie = res!.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`${PREVIEW_COOKIE}=${await previewToken(KEY)}`);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).not.toContain(KEY);
  });

  it("never redirects off-site", async () => {
    const res = await comingSoonGate(req(`/preview?key=${KEY}&next=//evil.example`), KEY);
    expect(res!.headers.get("location")).toBe(`${ORIGIN}/`);
  });

  it("refuses a wrong key without saying so", async () => {
    expect(await isGatePage(await comingSoonGate(req("/preview?key=wrong"), KEY))).toBe(true);
    expect(await isGatePage(await comingSoonGate(req("/preview"), KEY))).toBe(true);
  });

  it("lets a tester with the cookie see the real site", async () => {
    const cookie = `${PREVIEW_COOKIE}=${await previewToken(KEY)}`;
    expect(await comingSoonGate(req("/", cookie), KEY)).toBeNull();
    expect(await comingSoonGate(req("/admin", cookie), KEY)).toBeNull();
  });

  it("logs testers out when the key is rotated", async () => {
    const cookie = `${PREVIEW_COOKIE}=${await previewToken(KEY)}`;
    expect(await isGatePage(await comingSoonGate(req("/", cookie), "r".repeat(32)))).toBe(true);
    expect(await isGatePage(await comingSoonGate(req("/", `${PREVIEW_COOKIE}=forged`), KEY))).toBe(true);
  });

  it("keeps the site gated but refuses every unlock when the key is too short", async () => {
    const short = "short-key";
    expect(await isGatePage(await comingSoonGate(req(`/preview?key=${short}`), short))).toBe(true);
    const cookie = `${PREVIEW_COOKIE}=${await previewToken(short)}`;
    expect(await isGatePage(await comingSoonGate(req("/", cookie), short))).toBe(true);
  });

  it("clears the cookie on /preview?exit=1", async () => {
    const res = await comingSoonGate(req("/preview?exit=1"), KEY);
    expect(res!.status).toBe(303);
    expect(res!.headers.get("set-cookie")).toMatch(new RegExp(`${PREVIEW_COOKIE}=;.*Max-Age=0`, "i"));
  });
});
