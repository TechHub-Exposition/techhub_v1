import { describe, expect, it } from "vitest";
import { DISMISS_DAYS, isIosSafari, isQuietPath, shouldOffer, showsOnScreen, wasDismissedRecently } from "./install-prompt";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1";
const IPHONE_INSTAGRAM =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 360.0.0.30.109";
const IPAD_DESKTOP_MODE =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

describe("isIosSafari", () => {
  it("accepts Safari on iPhone and on an iPad in desktop mode", () => {
    expect(isIosSafari(IPHONE_SAFARI, 5)).toBe(true);
    expect(isIosSafari(IPAD_DESKTOP_MODE, 5)).toBe(true);
  });

  it("rejects other iOS browsers, in-app browsers, Mac Safari and Android", () => {
    expect(isIosSafari(IPHONE_CHROME, 5)).toBe(false);
    expect(isIosSafari(IPHONE_INSTAGRAM, 5)).toBe(false);
    expect(isIosSafari(IPAD_DESKTOP_MODE, 0)).toBe(false);
    expect(isIosSafari(ANDROID_CHROME, 5)).toBe(false);
  });
});

describe("isQuietPath", () => {
  it("keeps the sheet off event pages and mid-task routes", () => {
    for (const p of ["/e/hackx-2027", "/auth/callback", "/login", "/admin", "/me/settings", "/submit"]) {
      expect(isQuietPath(p)).toBe(true);
    }
  });

  it("allows browsing pages, including ones that only share a prefix", () => {
    for (const p of ["/", "/explore", "/events", "/calendar", "/pages", "/media"]) {
      expect(isQuietPath(p)).toBe(false);
    }
  });
});

describe("wasDismissedRecently", () => {
  const now = Date.UTC(2026, 11, 17);
  const day = 24 * 60 * 60 * 1000;

  it(`hides the sheet for ${DISMISS_DAYS} days after Not now`, () => {
    expect(wasDismissedRecently(String(now - day), now)).toBe(true);
    expect(wasDismissedRecently(String(now - (DISMISS_DAYS + 1) * day), now)).toBe(false);
  });

  it("ignores missing or garbled values", () => {
    expect(wasDismissedRecently(null, now)).toBe(false);
    expect(wasDismissedRecently("soon", now)).toBe(false);
  });
});

describe("shouldOffer", () => {
  const base = { platform: "prompt" as const, standalone: false, pathname: "/", pageViews: 2, dismissedAt: null, now: 0 };

  it("offers on the second page view of a visit", () => {
    expect(shouldOffer(base)).toBe(true);
    expect(shouldOffer({ ...base, platform: "ios" })).toBe(true);
    expect(shouldOffer({ ...base, pageViews: 1 })).toBe(false);
  });

  it("never offers when installed, unsupported, on a quiet page or after Not now", () => {
    expect(shouldOffer({ ...base, standalone: true })).toBe(false);
    expect(shouldOffer({ ...base, platform: "none" })).toBe(false);
    expect(shouldOffer({ ...base, pathname: "/e/hackx-2027" })).toBe(false);
    expect(shouldOffer({ ...base, dismissedAt: "0", now: 1000 })).toBe(false);
  });
});

describe("showsOnScreen", () => {
  it("shows on phones for both install paths", () => {
    expect(showsOnScreen("prompt", true)).toBe(true);
    expect(showsOnScreen("ios", true)).toBe(true);
  });
  it("shows on desktop only where the browser installs in one click", () => {
    expect(showsOnScreen("prompt", false)).toBe(true);
    expect(showsOnScreen("ios", false)).toBe(false);
  });
});
