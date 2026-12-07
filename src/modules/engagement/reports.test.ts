import { describe, expect, it } from "vitest";
import { reportCommentSchema, reportEventSchema } from "./reports";

describe("reportEventSchema (FR-VER-7)", () => {
  const eventId = "30000000-0000-4000-8000-000000000001";

  it("accepts a valid reason with no note", () => {
    expect(reportEventSchema.safeParse({ eventId, reason: "spam" }).success).toBe(true);
  });

  it("requires a note when the reason is 'other'", () => {
    expect(reportEventSchema.safeParse({ eventId, reason: "other" }).success).toBe(false);
    expect(reportEventSchema.safeParse({ eventId, reason: "other", note: "" }).success).toBe(false);
    expect(reportEventSchema.safeParse({ eventId, reason: "other", note: "Fake speaker list" }).success).toBe(true);
  });

  it("rejects an unknown reason or a note over 500 characters", () => {
    expect(reportEventSchema.safeParse({ eventId, reason: "harassment" }).success).toBe(false);
    expect(reportEventSchema.safeParse({ eventId, reason: "spam", note: "x".repeat(501) }).success).toBe(false);
  });
});

describe("reportCommentSchema (FR-CMT-7)", () => {
  const commentId = "30000000-0000-4000-8000-000000000001";

  it("accepts a valid reason with no note", () => {
    expect(reportCommentSchema.safeParse({ commentId, reason: "spam" }).success).toBe(true);
    expect(reportCommentSchema.safeParse({ commentId, reason: "harassment" }).success).toBe(true);
    expect(reportCommentSchema.safeParse({ commentId, reason: "misinformation" }).success).toBe(true);
  });

  it("requires a note when the reason is 'other', and rejects event-only reasons", () => {
    expect(reportCommentSchema.safeParse({ commentId, reason: "other" }).success).toBe(false);
    expect(reportCommentSchema.safeParse({ commentId, reason: "other", note: "Targeted abuse" }).success).toBe(true);
    expect(reportCommentSchema.safeParse({ commentId, reason: "scam" }).success).toBe(false);
  });
});
