import { describe, expect, it } from "vitest";
import { VerifiedBadge } from "./verified-badge";

describe("VerifiedBadge (FR-VER-1)", () => {
  it("returns null when verified is false, regardless of name text", () => {
    expect(VerifiedBadge({ verified: false })).toBeNull();
  });

  it("renders a badge element only when verified is true", () => {
    const el = VerifiedBadge({ verified: true });
    expect(el).not.toBeNull();
    expect(el?.props["data-testid"]).toBe("verified-badge");
  });
});
