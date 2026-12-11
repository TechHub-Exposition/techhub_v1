import { describe, expect, it } from "vitest";
import { timeUntilEvent } from "./countdown";

describe("timeUntilEvent", () => {
  it("calculates days, hours, minutes and seconds from the event timestamp", () => {
    expect(timeUntilEvent("2026-12-13T01:02:03Z", Date.parse("2026-12-12T00:00:00Z"))).toEqual({ days: 1, hours: 1, minutes: 2, seconds: 3, started: false });
  });
  it("does not mark an event started early or count below zero", () => {
    expect(timeUntilEvent("2026-12-12T00:00:00Z", Date.parse("2026-12-11T23:59:59.500Z"))?.seconds).toBe(1);
    expect(timeUntilEvent("2026-12-12T00:00:00Z", Date.parse("2026-12-12T00:00:01Z"))).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0, started: true });
    expect(timeUntilEvent("invalid", 0)).toBeNull();
  });
});
