import { describe, expect, it } from "vitest";
import { snowState } from "./christmas-snow";

const visit = { now: Date.parse("2026-12-25T12:00:00+05:30"), pathname: "/", reducedMotion: false, turnedOff: false };

describe("snowState", () => {
  it("snows on public pages, event pages included", () => {
    expect(snowState(visit)).toBe("on");
    expect(snowState({ ...visit, pathname: "/e/hackx-2027" })).toBe("on");
  });

  it("runs through December 27 in Sri Lanka and stops at midnight", () => {
    expect(snowState({ ...visit, now: Date.parse("2026-12-27T23:59:59+05:30") })).toBe("on");
    expect(snowState({ ...visit, now: Date.parse("2026-12-28T00:00:00+05:30") })).toBe("none");
  });

  it("keeps the button when a visitor turns the snow off", () => {
    expect(snowState({ ...visit, turnedOff: true })).toBe("off");
  });

  it("shows nothing under reduced motion or on form, sign-in and admin pages", () => {
    expect(snowState({ ...visit, reducedMotion: true })).toBe("none");
    for (const pathname of ["/me", "/submit/event", "/login", "/admin/pages"]) {
      expect(snowState({ ...visit, pathname })).toBe("none");
    }
    expect(snowState({ ...visit, pathname: "/mentors" })).toBe("on");
  });
});
