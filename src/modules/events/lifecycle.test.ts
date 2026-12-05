import { describe, expect, it } from "vitest";
import {
  needsPublicRevalidation,
  publishedOnInsert,
  publishedWithoutReview,
  unpublishedByEdit,
} from "./lifecycle";

describe("publishedOnInsert (FR-VER-2)", () => {
  it("publishes approved inserts, including auto-approved ones", () => {
    expect(publishedOnInsert({ status: "approved" })).toBe(true);
  });

  it("does not publish pending or rejected inserts", () => {
    expect(publishedOnInsert({ status: "pending" })).toBe(false);
    expect(publishedOnInsert({ status: "rejected" })).toBe(false);
  });
});

describe("publishedWithoutReview (FR-VER-3)", () => {
  it("treats an approved edit that stays approved as published without review", () => {
    expect(publishedWithoutReview({ status: "approved" }, { status: "approved" })).toBe(true);
  });

  it("does not treat edits of unpublished events as live", () => {
    expect(publishedWithoutReview({ status: "pending" }, { status: "approved" })).toBe(false);
    expect(publishedWithoutReview({ status: "approved" }, { status: "pending" })).toBe(false);
  });
});

describe("unpublishedByEdit", () => {
  it("detects an approved event leaving the public routes for re-review", () => {
    expect(unpublishedByEdit({ status: "approved" }, { status: "pending" })).toBe(true);
    expect(unpublishedByEdit({ status: "approved" }, { status: "rejected" })).toBe(true);
  });

  it("ignores edits that never touched an approved event", () => {
    expect(unpublishedByEdit({ status: "pending" }, { status: "pending" })).toBe(false);
  });
});

describe("needsPublicRevalidation", () => {
  it("covers every transition that changes what the public routes show", () => {
    expect(needsPublicRevalidation({ status: "approved" }, { status: "approved" })).toBe(true);
    expect(needsPublicRevalidation({ status: "approved" }, { status: "pending" })).toBe(true);
    expect(needsPublicRevalidation({ status: "pending" }, { status: "pending" })).toBe(false);
    expect(needsPublicRevalidation({ status: "pending" }, { status: "approved" })).toBe(false);
  });
});
