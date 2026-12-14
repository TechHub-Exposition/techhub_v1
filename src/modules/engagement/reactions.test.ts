import { describe, expect, it } from "vitest";
import { clearReactionSchema, getMyReactionSchema, getMyReactionsSchema, setReactionSchema } from "./reactions";

describe("setReactionSchema (FR-RX-1, FR-RX-2)", () => {
  const eventId = "30000000-0000-4000-8000-000000000001";

  it("accepts a valid eventId and kind", () => {
    expect(setReactionSchema.safeParse({ eventId, kind: "interested" }).success).toBe(true);
    expect(setReactionSchema.safeParse({ eventId, kind: "going" }).success).toBe(true);
  });

  it("rejects an unknown kind or a malformed eventId", () => {
    expect(setReactionSchema.safeParse({ eventId, kind: "attending" }).success).toBe(false);
    expect(setReactionSchema.safeParse({ eventId: "not-a-uuid", kind: "going" }).success).toBe(false);
  });
});

describe("clearReactionSchema and getMyReactionSchema", () => {
  const eventId = "30000000-0000-4000-8000-000000000001";

  it("accept a valid eventId only", () => {
    expect(clearReactionSchema.safeParse({ eventId }).success).toBe(true);
    expect(getMyReactionSchema.safeParse({ eventId }).success).toBe(true);
  });

  it("reject a malformed eventId", () => {
    expect(clearReactionSchema.safeParse({ eventId: "nope" }).success).toBe(false);
    expect(getMyReactionSchema.safeParse({ eventId: "nope" }).success).toBe(false);
  });
});

describe("seeded PostgreSQL event IDs", () => {
  const eventId = "00000000-0000-4000-c000-000000000011";

  it("allows setting, switching, reading and clearing reactions", () => {
    for (const kind of ["going", "interested"]) {
      expect(setReactionSchema.parse({ eventId, kind })).toEqual({ eventId, kind });
    }
    expect(getMyReactionSchema.parse({ eventId })).toEqual({ eventId });
    expect(clearReactionSchema.parse({ eventId })).toEqual({ eventId });
  });

  it("accepts mixed feed IDs but rejects malformed IDs", () => {
    const eventIds = [eventId, "30000000-0000-4000-8000-000000000001"];
    expect(getMyReactionsSchema.parse({ eventIds })).toEqual({ eventIds });
    expect(getMyReactionsSchema.safeParse({ eventIds: [...eventIds, "invalid"] }).success).toBe(false);
  });
});
