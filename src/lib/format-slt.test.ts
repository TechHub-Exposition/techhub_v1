import { describe, expect, it } from "vitest";
import { formatEventDateTimeSlt } from "./format-slt";

describe("formatEventDateTimeSlt (C-4)", () => {
  it("formats UTC timestamps in Asia/Colombo (SLT) regardless of machine TZ", () => {
    // 2026-12-10T04:00:00Z = 09:30 AM SLT (+05:30)
    const formatted = formatEventDateTimeSlt("2026-12-10T04:00:00Z");
    expect(formatted).toContain("9:30");
    expect(formatted).toContain("SLT");
  });
});
