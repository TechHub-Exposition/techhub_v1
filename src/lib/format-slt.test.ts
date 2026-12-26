import { describe, expect, it } from "vitest";
import { formatEventDateTimeSlt, formatRelativeTime, formatSltDateKey, formatSltDayHeading, formatSltTime } from "./format-slt";

describe("formatEventDateTimeSlt (C-4)", () => {
  it("formats UTC timestamps in Asia/Colombo (SLT) regardless of machine TZ", () => {
    // 2026-12-10T04:00:00Z = 09:30 AM SLT (+05:30)
    const formatted = formatEventDateTimeSlt("2026-12-10T04:00:00Z");
    expect(formatted).toContain("9:30");
    expect(formatted).toContain("SLT");
  });

  it("groups and formats schedule dates/times in SLT rather than UTC", () => {
    // 03:30 UTC = 09:00 SLT same day
    expect(formatSltDateKey("2026-12-20T03:30:00Z")).toBe("2026-12-20");
    expect(formatSltTime("2026-12-20T03:30:00Z")).toBe("9:00 AM");

    // 20:00 UTC = 01:30 SLT next day
    expect(formatSltDateKey("2026-12-20T20:00:00Z")).toBe("2026-12-21");
    expect(formatSltTime("2026-12-20T20:00:00Z")).toBe("1:30 AM");
  });

  it("formats an SLT day key as a readable heading", () => {
    expect(formatSltDayHeading("2026-12-20")).toBe("Sun, Dec 20, 2026");
    expect(formatSltDayHeading(formatSltDateKey("2026-12-20T20:00:00Z"))).toBe("Mon, Dec 21, 2026");
  });
});

describe("formatRelativeTime (FR-CMT-3)", () => {
  const now = new Date("2026-12-10T12:00:00Z");

  it("formats seconds, minutes, hours and days ago", () => {
    expect(formatRelativeTime("2026-12-10T11:59:50Z", now)).toBe("just now");
    expect(formatRelativeTime("2026-12-10T11:55:00Z", now)).toBe("5m ago");
    expect(formatRelativeTime("2026-12-10T09:00:00Z", now)).toBe("3h ago");
    expect(formatRelativeTime("2026-12-08T12:00:00Z", now)).toBe("2d ago");
  });

  it("falls back to months and years for older comments", () => {
    expect(formatRelativeTime("2026-10-10T12:00:00Z", now)).toBe("2mo ago");
    expect(formatRelativeTime("2024-12-10T12:00:00Z", now)).toBe("2y ago");
  });
});
