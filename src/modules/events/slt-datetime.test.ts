import { describe, expect, it } from "vitest";
import { fromSltInputValue, toSltInputValue } from "./slt-datetime";

describe("SLT datetime-local conversion (C-4)", () => {
  it("shows a UTC timestamp as Sri Lanka wall-clock time", () => {
    expect(toSltInputValue("2026-12-20T12:30:00Z")).toBe("2026-12-20T18:00");
    expect(toSltInputValue("2026-12-20T18:00:00+05:30")).toBe("2026-12-20T18:00");
  });

  it("reads an input value as SLT, across midnight UTC", () => {
    expect(fromSltInputValue("2026-12-21T02:00")).toBe("2026-12-21T02:00:00+05:30");
    expect(new Date(fromSltInputValue("2026-12-21T02:00")).toISOString()).toBe("2026-12-20T20:30:00.000Z");
    expect(fromSltInputValue("")).toBe("");
  });

  it("round-trips", () => {
    const v = "2026-01-01T00:15";
    expect(toSltInputValue(fromSltInputValue(v))).toBe(v);
  });
});
