import { describe, expect, it } from "vitest";
import { resolveReportSchema } from "./reports";

describe("resolveReportSchema (FR-VER-7)", () => {
  const targetId = "30000000-0000-4000-8000-000000000001";

  it("accepts an event with 'actioned' or 'dismiss'", () => {
    expect(resolveReportSchema.safeParse({ targetType: "event", targetId, action: "actioned" }).success).toBe(true);
    expect(resolveReportSchema.safeParse({ targetType: "event", targetId, action: "dismiss" }).success).toBe(true);
  });

  it("accepts a comment with 'hide' or 'dismiss'", () => {
    expect(resolveReportSchema.safeParse({ targetType: "comment", targetId, action: "hide" }).success).toBe(true);
    expect(resolveReportSchema.safeParse({ targetType: "comment", targetId, action: "dismiss" }).success).toBe(true);
  });

  it("rejects an action that doesn't match public.resolve_report's valid combinations", () => {
    expect(resolveReportSchema.safeParse({ targetType: "event", targetId, action: "hide" }).success).toBe(false);
    expect(resolveReportSchema.safeParse({ targetType: "comment", targetId, action: "actioned" }).success).toBe(false);
  });
});
