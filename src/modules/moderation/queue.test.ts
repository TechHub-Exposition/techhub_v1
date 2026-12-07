import { describe, expect, it } from "vitest";
import {
  approveEventSchema,
  approvePageSchema,
  linkPageInstitutionSchema,
  mergePageSchema,
  rejectEventSchema,
  rejectPageSchema,
  revertEventEditSchema,
  getSubmitterContactSchema,
} from "./queue";

const idA = "11111111-1111-4111-8111-111111111111";
const idB = "22222222-2222-4222-8222-222222222222";

describe("approveEventSchema / approvePageSchema (FR-ADM-3, -5)", () => {
  it("accepts a valid uuid", () => {
    expect(approveEventSchema.safeParse({ eventId: idA }).success).toBe(true);
    expect(approvePageSchema.safeParse({ pageId: idA }).success).toBe(true);
  });

  it("rejects a non-uuid id", () => {
    expect(approveEventSchema.safeParse({ eventId: "not-a-uuid" }).success).toBe(false);
    expect(approvePageSchema.safeParse({ pageId: "not-a-uuid" }).success).toBe(false);
  });
});

describe("rejectEventSchema / rejectPageSchema (FR-ADM-3, -5)", () => {
  it("requires a non-empty, trimmed reason", () => {
    expect(rejectEventSchema.safeParse({ eventId: idA, reason: "Spam" }).success).toBe(true);
    expect(rejectEventSchema.safeParse({ eventId: idA, reason: "   " }).success).toBe(false);
    expect(rejectPageSchema.safeParse({ pageId: idA, reason: "" }).success).toBe(false);
  });

  it("rejects a reason over 1000 characters", () => {
    expect(rejectEventSchema.safeParse({ eventId: idA, reason: "x".repeat(1001) }).success).toBe(false);
  });
});

describe("mergePageSchema (FR-ADM-5)", () => {
  it("accepts two different pages", () => {
    const parsed = mergePageSchema.safeParse({ fromId: idA, toId: idB });
    expect(parsed.success).toBe(true);
  });

  it("rejects merging a page into itself", () => {
    const parsed = mergePageSchema.safeParse({ fromId: idA, toId: idA });
    expect(parsed.success).toBe(false);
  });
});

describe("linkPageInstitutionSchema (FR-ADM-5)", () => {
  it("accepts an institution id or null to clear it", () => {
    expect(linkPageInstitutionSchema.safeParse({ pageId: idA, institutionId: idB }).success).toBe(true);
    expect(linkPageInstitutionSchema.safeParse({ pageId: idA, institutionId: null }).success).toBe(true);
  });

  it("rejects a non-uuid institution id", () => {
    expect(linkPageInstitutionSchema.safeParse({ pageId: idA, institutionId: "nope" }).success).toBe(false);
  });
});

describe("revertEventEditSchema (FR-ADM-11)", () => {
  it("accepts a positive audit id, with or without a slug", () => {
    expect(revertEventEditSchema.safeParse({ auditId: 5 }).success).toBe(true);
    expect(revertEventEditSchema.safeParse({ auditId: 5, slug: "some-event" }).success).toBe(true);
  });

  it("rejects a non-positive or non-integer audit id", () => {
    expect(revertEventEditSchema.safeParse({ auditId: 0 }).success).toBe(false);
    expect(revertEventEditSchema.safeParse({ auditId: -1 }).success).toBe(false);
    expect(revertEventEditSchema.safeParse({ auditId: 1.5 }).success).toBe(false);
  });
});

describe("getSubmitterContactSchema (FR-ADM-12)", () => {
  it("accepts a valid event id and rejects a non-uuid", () => {
    expect(getSubmitterContactSchema.safeParse({ eventId: idA }).success).toBe(true);
    expect(getSubmitterContactSchema.safeParse({ eventId: "nope" }).success).toBe(false);
  });
});
