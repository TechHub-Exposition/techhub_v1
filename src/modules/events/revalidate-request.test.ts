import { describe, expect, it } from "vitest";
import { isAuthorizedRevalidate, revalidateRequestSchema } from "./revalidate-request";

const secret = "s".repeat(40);

describe("isAuthorizedRevalidate", () => {
  it("accepts only the exact bearer secret", () => {
    expect(isAuthorizedRevalidate(`Bearer ${secret}`, secret)).toBe(true);
    expect(isAuthorizedRevalidate(`Bearer ${secret}x`, secret)).toBe(false);
    expect(isAuthorizedRevalidate(`Bearer ${secret.slice(1)}`, secret)).toBe(false);
    expect(isAuthorizedRevalidate(secret, secret)).toBe(false);
    expect(isAuthorizedRevalidate(null, secret)).toBe(false);
  });

  it("rejects everything when the secret is unset or shorter than 32 characters", () => {
    expect(isAuthorizedRevalidate("Bearer ", undefined)).toBe(false);
    expect(isAuthorizedRevalidate("Bearer short", "short")).toBe(false);
  });
});

describe("revalidateRequestSchema", () => {
  it("accepts slugs and page handles and defaults to empty lists", () => {
    expect(revalidateRequestSchema.parse({})).toEqual({ slugs: [], pageHandles: [] });
    expect(revalidateRequestSchema.parse({ slugs: ["rextro-2025-2025-12-13"], pageHandles: ["ecsc_uok"] }).slugs).toHaveLength(1);
  });

  it("rejects paths and odd characters", () => {
    expect(revalidateRequestSchema.safeParse({ slugs: ["../admin"] }).success).toBe(false);
    expect(revalidateRequestSchema.safeParse({ pageHandles: ["Bad-Handle"] }).success).toBe(false);
  });
});
