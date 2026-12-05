import { describe, expect, it } from "vitest";
import { formatJoinedMonth, initialsOf, normalizeHandle } from "./profile-format";

describe("normalizeHandle (FR-PRO-2)", () => {
  it("lowercases valid handles", () => {
    expect(normalizeHandle("Nimali_01")).toBe("nimali_01");
    expect(normalizeHandle("abc")).toBe("abc");
  });
  it("rejects anything the DB CHECK would reject", () => {
    for (const bad of ["ab", "a".repeat(31), "has-dash", "dot.ted", "%E0%B6%85bc", "a b c", "../me", "%zz"]) {
      expect(normalizeHandle(bad)).toBeNull();
    }
  });
});

describe("initialsOf", () => {
  it("takes first and last word", () => {
    expect(initialsOf("Nimali Perera")).toBe("NP");
    expect(initialsOf("Kasun de Silva")).toBe("KS");
    expect(initialsOf("kasun")).toBe("K");
    expect(initialsOf("   ")).toBe("?");
  });
});

describe("formatJoinedMonth (C-4)", () => {
  it("uses Sri Lanka time, not the server's zone", () => {
    // 20:00 UTC on 30 Nov is 01:30 on 1 Dec in Colombo.
    expect(formatJoinedMonth("2026-11-30T20:00:00Z")).toBe("December 2026");
  });
});
