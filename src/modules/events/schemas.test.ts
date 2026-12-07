import { describe, expect, it } from "vitest";
import { cancelEventSchema, editEventSchema, submitEventSchema } from "./schemas";

const valid = {
  type: "meetups",
  subtype: "community-meetup",
  topics: ["ai"],
  title: "Colombo AI Meetup",
  summary: "An evening of talks on applied AI in Sri Lanka.",
  starts_at: "2026-12-20T18:00:00+05:30",
  ends_at: "2026-12-20T20:00:00+05:30",
  mode: "in_person" as const,
  venue_name: "Hatch",
  city: "colombo",
  registration_mode: "url" as const,
  registration_url: "https://example.com/register",
  turnstileToken: "test-token",
};

const issuePaths = (r: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  r.error?.issues.map((i) => i.path.join(".")) ?? [];

describe("submitEventSchema", () => {
  it("accepts SLT offsets and UTC times (C-4)", () => {
    expect(submitEventSchema.safeParse(valid).success).toBe(true);
    expect(
      submitEventSchema.safeParse({
        ...valid,
        starts_at: "2026-12-20T12:30:00Z",
        ends_at: "2026-12-20T14:30:00Z",
      }).success,
    ).toBe(true);
  });

  it.each(["http://example.com/r", "javascript:alert(1)", "ftp://example.com"])(
    "rejects non-https registration URL %s (rule 8)",
    (url) => {
      const r = submitEventSchema.safeParse({ ...valid, registration_url: url });
      expect(issuePaths(r)).toContain("registration_url");
    },
  );

  it("rejects a non-https online link", () => {
    const r = submitEventSchema.safeParse({ ...valid, mode: "online", online_url: "http://x.com" });
    expect(issuePaths(r)).toContain("online_url");
  });

  it("accepts an optional https photo album link, or none (FR-SUB-1)", () => {
    expect(
      submitEventSchema.safeParse({ ...valid, photo_album_url: "https://flickr.com/photos/x/albums/1" })
        .success,
    ).toBe(true);
    expect(submitEventSchema.safeParse({ ...valid, photo_album_url: "" }).success).toBe(true);
  });

  it.each(["http://example.com/album", "javascript:alert(1)", `https://example.com/${"a".repeat(500)}`])(
    "rejects photo album link %s (rule 8, DB CHECK)",
    (url) => {
      const r = submitEventSchema.safeParse({ ...valid, photo_album_url: url });
      expect(issuePaths(r)).toContain("photo_album_url");
    },
  );

  it("rejects an end before the start (events_time_order)", () => {
    const r = submitEventSchema.safeParse({ ...valid, ends_at: "2026-12-20T17:00:00+05:30" });
    expect(issuePaths(r)).toEqual(["ends_at"]);
  });

  it("requires venue and city unless online (events_location)", () => {
    const noPlace = { ...valid, venue_name: undefined, city: undefined };
    expect(issuePaths(submitEventSchema.safeParse(noPlace))).toEqual(["venue_name"]);
    expect(submitEventSchema.safeParse({ ...noPlace, mode: "online" }).success).toBe(true);
  });

  it("enforces registration mode consistency (events_registration)", () => {
    const noUrl = { ...valid, registration_url: undefined };
    expect(issuePaths(submitEventSchema.safeParse(noUrl))).toEqual(["registration_url"]);
    expect(
      issuePaths(submitEventSchema.safeParse({ ...valid, registration_mode: "none" })),
    ).toEqual(["registration_url"]);
    expect(submitEventSchema.safeParse({ ...noUrl, registration_mode: "none" }).success).toBe(true);
  });

  it("rejects repeated topics, bad slugs and oversized tags", () => {
    expect(issuePaths(submitEventSchema.safeParse({ ...valid, topics: ["ai", "ai"] }))).toEqual([
      "topics",
    ]);
    expect(issuePaths(submitEventSchema.safeParse({ ...valid, city: "Colombo 7" }))).toEqual([
      "city",
    ]);
    expect(
      issuePaths(submitEventSchema.safeParse({ ...valid, tags: ["x".repeat(25)] })),
    ).toEqual(["tags.0"]);
  });

  it("drops fields a client must never set (P0 rule 6)", () => {
    const r = submitEventSchema.safeParse({
      ...valid,
      status: "approved",
      submitted_by: "00000000-0000-0000-0000-000000000000",
      auto_approved: true,
    });
    expect(r.success).toBe(true);
    expect(r.data).not.toHaveProperty("status");
    expect(r.data).not.toHaveProperty("submitted_by");
    expect(r.data).not.toHaveProperty("auto_approved");
  });
});

describe("editEventSchema", () => {
  const eventId = "11111111-1111-4111-8111-111111111111";

  it("accepts a partial edit without cross-field fields", () => {
    expect(editEventSchema.safeParse({ eventId, title: "New title here" }).success).toBe(true);
  });

  it("validates a photo album link edit", () => {
    expect(
      editEventSchema.safeParse({ eventId, photo_album_url: "https://photos.app.goo.gl/abc" }).success,
    ).toBe(true);
    expect(editEventSchema.safeParse({ eventId, photo_album_url: "" }).success).toBe(true);
    expect(
      issuePaths(editEventSchema.safeParse({ eventId, photo_album_url: "http://x.com/a" })),
    ).toContain("photo_album_url");
  });

  it("checks time order when both times are sent", () => {
    const r = editEventSchema.safeParse({
      eventId,
      starts_at: "2026-12-20T18:00:00+05:30",
      ends_at: "2026-12-20T18:00:00+05:30",
    });
    expect(issuePaths(r)).toEqual(["ends_at"]);
  });

  it("rejects http links on edit too", () => {
    expect(
      issuePaths(editEventSchema.safeParse({ eventId, registration_url: "http://x.com" })),
    ).toContain("registration_url");
  });
});

describe("cancelEventSchema (FR-SUB-9)", () => {
  it("accepts a valid uuid and rejects anything else", () => {
    expect(cancelEventSchema.safeParse({ eventId: "11111111-1111-4111-8111-111111111111" }).success).toBe(true);
    expect(cancelEventSchema.safeParse({ eventId: "not-a-uuid" }).success).toBe(false);
    expect(cancelEventSchema.safeParse({}).success).toBe(false);
  });
});
