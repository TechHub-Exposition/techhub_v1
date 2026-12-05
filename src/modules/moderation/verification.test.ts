import { describe, expect, it } from "vitest";
import {
  buildVerificationMessage,
  setVerifiedSchema,
  unpublishAllSchema,
  unpublishEventSchema,
} from "./verification";

const validId = "11111111-1111-4111-8111-111111111111";

describe("verification schemas (FR-VER-1, FR-VER-6)", () => {
  it("accepts valid setVerified input for page and profile", () => {
    expect(
      setVerifiedSchema.safeParse({
        targetType: "page",
        targetId: validId,
        verified: true,
        reason: "Known university club confirmed via official page",
        handle: "gdg_colombo",
      }).success,
    ).toBe(true);

    expect(
      setVerifiedSchema.safeParse({
        targetType: "profile",
        targetId: validId,
        verified: false,
        reason: "Account compromised",
      }).success,
    ).toBe(true);
  });

  it("rejects invalid targetType, UUID, or short reason", () => {
    expect(
      setVerifiedSchema.safeParse({
        targetType: "event",
        targetId: validId,
        verified: true,
        reason: "Valid reason",
      }).success,
    ).toBe(false);

    expect(
      setVerifiedSchema.safeParse({
        targetType: "page",
        targetId: "not-a-uuid",
        verified: true,
        reason: "Valid reason",
      }).success,
    ).toBe(false);

    expect(
      setVerifiedSchema.safeParse({
        targetType: "page",
        targetId: validId,
        verified: true,
        reason: "no",
      }).success,
    ).toBe(false);
  });

  it("validates unpublishEvent and unpublishAll payloads", () => {
    expect(
      unpublishEventSchema.safeParse({
        eventId: validId,
        reason: "Misleading registration link",
        abuse: true,
        slug: "hackx-2026",
      }).success,
    ).toBe(true);

    expect(
      unpublishAllSchema.safeParse({
        targetType: "page",
        targetId: validId,
        reason: "Spam wave from compromised page",
      }).success,
    ).toBe(true);
  });
});

describe("buildVerificationMessage (FR-VER-8)", () => {
  it("includes 2-step verification prompt for Google or LinkedIn when verified", () => {
    const msg = buildVerificationMessage({
      targetType: "page",
      displayName: "GDG Colombo",
      verified: true,
    });

    expect(msg.subject).toContain("GDG Colombo");
    expect(msg.body).toMatch(/2-step verification/i);
    expect(msg.body).toMatch(/Google or LinkedIn/i);
    expect(msg.checklist.length).toBeGreaterThanOrEqual(4);
  });

  it("returns unverified notice when verified is false", () => {
    const msg = buildVerificationMessage({
      targetType: "profile",
      displayName: "Kasun",
      verified: false,
    });

    expect(msg.subject).toContain("removed");
    expect(msg.body).toContain("normal admin review");
  });
});
