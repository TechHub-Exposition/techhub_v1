import { describe, expect, it } from "vitest";
import {
  addInstitutionSchema,
  institutionRequestSchema,
  mapInstitutionError,
  mergeInstitutionSchema,
  resolveInstitutionRequestSchema,
} from "./schema";

const idA = "11111111-1111-4111-8111-111111111111";
const idB = "22222222-2222-4222-8222-222222222222";

describe("addInstitutionSchema (FR-ADM-10)", () => {
  it("accepts a valid institution and normalises optional fields", () => {
    const parsed = addInstitutionSchema.safeParse({
      slug: "  Test-Uni  ",
      name: "Test University",
      shortName: "  ",
      kind: "university",
      city: "",
      website: "",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.slug).toBe("test-uni");
      expect(parsed.data.shortName).toBeNull();
      expect(parsed.data.city).toBeNull();
      expect(parsed.data.website).toBeNull();
    }
  });

  it("rejects an invalid slug, short name, or non-https website", () => {
    expect(
      addInstitutionSchema.safeParse({
        slug: "Not A Slug!",
        name: "Test University",
        shortName: "",
        kind: "university",
        city: "",
        website: "",
      }).success,
    ).toBe(false);

    expect(
      addInstitutionSchema.safeParse({
        slug: "test-uni",
        name: "X",
        shortName: "",
        kind: "university",
        city: "",
        website: "",
      }).success,
    ).toBe(false);

    expect(
      addInstitutionSchema.safeParse({
        slug: "test-uni",
        name: "Test University",
        shortName: "",
        kind: "university",
        city: "",
        website: "http://insecure.example.com",
      }).success,
    ).toBe(false);

    expect(
      addInstitutionSchema.safeParse({
        slug: "test-uni",
        name: "Test University",
        shortName: "",
        kind: "company",
        city: "",
        website: "",
      }).success,
    ).toBe(false);
  });
});

describe("mergeInstitutionSchema", () => {
  it("accepts two distinct institutions", () => {
    expect(mergeInstitutionSchema.safeParse({ fromId: idA, toId: idB }).success).toBe(true);
  });

  it("rejects merging an institution into itself", () => {
    const parsed = mergeInstitutionSchema.safeParse({ fromId: idA, toId: idA });
    expect(parsed.success).toBe(false);
  });
});

describe("resolveInstitutionRequestSchema", () => {
  it("accepts accept and decline, with or without an institution id", () => {
    expect(resolveInstitutionRequestSchema.safeParse({ requestId: idA, action: "decline" }).success).toBe(true);
    expect(
      resolveInstitutionRequestSchema.safeParse({ requestId: idA, action: "accept", institutionId: idB }).success,
    ).toBe(true);
  });

  it("rejects an unknown action", () => {
    expect(resolveInstitutionRequestSchema.safeParse({ requestId: idA, action: "ignore" }).success).toBe(false);
  });
});

describe("institutionRequestSchema", () => {
  it("trims and validates length", () => {
    const parsed = institutionRequestSchema.safeParse({ name: "  My Institute  " });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.name).toBe("My Institute");
    expect(institutionRequestSchema.safeParse({ name: "X" }).success).toBe(false);
  });
});

describe("mapInstitutionError", () => {
  it("maps known Postgres errors to field-specific messages", () => {
    expect(mapInstitutionError({ message: "forbidden" }).message).toMatch(/permission/i);
    expect(
      mapInstitutionError({ code: "42501", message: 'new row violates row-level security policy for table "institutions"' })
        .message,
    ).toMatch(/permission/i);
    expect(mapInstitutionError({ message: "same_institution" }).field).toBe("toId");
    expect(mapInstitutionError({ message: "rate_limited" }).message).toMatch(/per day/i);
    expect(mapInstitutionError({ code: "23505" }).field).toBe("slug");
  });

  it("falls back to a generic message for unknown errors", () => {
    expect(mapInstitutionError({ message: "something_else" }).message).not.toBe("");
  });
});
