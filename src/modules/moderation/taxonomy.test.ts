import { describe, expect, it } from "vitest";
import {
  addCitySchema,
  addSubtypeSchema,
  addTopicSchema,
  deleteLandingCopySchema,
  deleteSubtypeSchema,
  updateCitySchema,
  upsertLandingCopySchema,
} from "./taxonomy";

describe("addCitySchema / updateCitySchema (FR-ADM-13)", () => {
  it("accepts a valid slug and lowercases it", () => {
    const parsed = addCitySchema.safeParse({ slug: "Colombo", name: "Colombo", district: "Western", sort: 1 });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.slug).toBe("colombo");
  });

  it("rejects an invalid slug or short name", () => {
    expect(addCitySchema.safeParse({ slug: "Not A Slug!", name: "X", sort: 0 }).success).toBe(false);
    expect(addCitySchema.safeParse({ slug: "jaffna", name: "J", sort: 0 }).success).toBe(false);
  });

  it("defaults sort to 0 on add but requires it on update", () => {
    expect(addCitySchema.safeParse({ slug: "galle", name: "Galle" }).success).toBe(true);
    expect(updateCitySchema.safeParse({ slug: "galle", name: "Galle" }).success).toBe(false);
  });
});

describe("addTopicSchema (FR-ADM-13)", () => {
  it("accepts a valid topic", () => {
    expect(addTopicSchema.safeParse({ slug: "ai-ml", name: "AI/ML" }).success).toBe(true);
  });
});

describe("addSubtypeSchema / deleteSubtypeSchema (FR-ADM-13)", () => {
  it("requires both a type and a slug", () => {
    expect(addSubtypeSchema.safeParse({ type: "meetups", slug: "study-jam", name: "Study Jam" }).success).toBe(true);
    expect(deleteSubtypeSchema.safeParse({ type: "meetups", slug: "study-jam" }).success).toBe(true);
    expect(deleteSubtypeSchema.safeParse({ slug: "study-jam" }).success).toBe(false);
  });
});

describe("upsertLandingCopySchema / deleteLandingCopySchema (FR-ADM-13)", () => {
  it("accepts a valid facet, key and intro", () => {
    expect(
      upsertLandingCopySchema.safeParse({ facet: "city", key: "colombo", introMd: "## Events in Colombo" }).success,
    ).toBe(true);
  });

  it("rejects an unknown facet or an empty intro", () => {
    expect(upsertLandingCopySchema.safeParse({ facet: "nope", key: "colombo", introMd: "x" }).success).toBe(false);
    expect(upsertLandingCopySchema.safeParse({ facet: "city", key: "colombo", introMd: "" }).success).toBe(false);
    expect(deleteLandingCopySchema.safeParse({ facet: "city", key: "colombo" }).success).toBe(true);
  });
});
