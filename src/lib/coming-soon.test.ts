import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  LAUNCH_AT,
  PREVIEW_COOKIE,
  comingSoonGate,
  comingSoonHtml,
  isOpenPath,
  previewToken,
  resolveLaunchAt,
} from "./coming-soon";

const KEY = "k".repeat(32);
const ORIGIN = "https://techhub.exposition.lk";

function req(path: string, cookie?: string): NextRequest {
  return new NextRequest(`${ORIGIN}${path}`, cookie ? { headers: { cookie } } : undefined);
}

async function isGatePage(res: Response | null): Promise<boolean> {
  return res !== null && res.status === 200 && (await res.text()).includes('id="prelaunch-view"');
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

  it("lets robots.txt, revalidation, the IndexNow key file, the manifest and static images through", async () => {
    for (const path of ["/robots.txt", "/api/revalidate", "/abcdef1234567890.txt", "/images/x.webp", "/og/default.png", "/manifest.webmanifest", "/icons/icon-192.png"]) {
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

describe("comingSoonHtml", () => {
  const html = comingSoonHtml();

  it("counts down to 21 December 2026, 6:00 PM Sri Lanka time by default", () => {
    expect(new Date(LAUNCH_AT).toISOString()).toBe("2026-12-21T12:30:00.000Z");
    expect(html).toContain(`datetime="${LAUNCH_AT}"`);
    expect(html).toContain("Launching 21 December.");
    expect(html).toContain("21 December 2026 · 6:00 PM Sri Lanka time");
  });

  it("takes the launch time from COMING_SOON_LAUNCH_AT when it is a valid ISO time with an offset", () => {
    expect(resolveLaunchAt("2027-01-05T09:30:00+05:30")).toBe("2027-01-05T09:30:00+05:30");
    expect(resolveLaunchAt(" 2027-01-05T04:00:00Z ")).toBe("2027-01-05T04:00:00Z");
    for (const bad of [undefined, "", "tomorrow", "2027-01-05", "2027-01-05T09:30:00", "2027-13-45T99:00:00Z"]) {
      expect(resolveLaunchAt(bad), String(bad)).toBe(LAUNCH_AT);
    }
    const moved = comingSoonHtml("2027-01-05T09:30:00+05:30");
    expect(moved).toContain("Launching 5 January.");
    expect(moved).toContain("5 January 2027 · 9:30 AM Sri Lanka time");
    expect(moved).toContain('"2027-01-05T09:30:00+05:30"');
  });

  it("passes the launch setting through the gate", async () => {
    const res = await comingSoonGate(req("/"), KEY, "2027-01-05T09:30:00+05:30");
    expect(await res!.text()).toContain("Launching 5 January.");
  });

  it("loads nothing from third-party hosts and stays noindex", () => {
    expect(html).not.toMatch(/(src|href)="https?:\/\/(?!techhub\.exposition\.lk)/);
    expect(html).not.toContain("googleapis");
    expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
  });

  it("serves its font from /fonts, which the gate leaves open", () => {
    expect(html).toContain("/fonts/satoshi-variable.woff2");
    expect(isOpenPath("/fonts/satoshi-variable.woff2")).toBe(true);
  });
});
