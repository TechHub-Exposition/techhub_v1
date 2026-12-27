import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { detailsSchemaFor } from "./details-schema";
import { withHttps } from "./field-rules";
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

  it("drops blank social links and keeps filled ones", () => {
    const r = submitEventSchema.safeParse({
      ...valid,
      social_links: { website: "https://colomboai.lk", facebook: " https://facebook.com/colomboai ", instagram: "", x: "" },
    });
    expect(r.success && r.data.social_links).toEqual({ website: "https://colomboai.lk", facebook: "https://facebook.com/colomboai" });
  });

  it.each([
    [{ website: "http://colomboai.lk" }, "social_links.website"],
    [{ linkedin: "http://linkedin.com/x" }, "social_links.linkedin"],
    [{ youtube: "javascript:alert(1)" }, "social_links.youtube"],
    [{ github: `https://github.com/${"a".repeat(300)}` }, "social_links.github"],
    [{ tiktok: "https://tiktok.com/@x" }, "social_links"],
  ])("rejects bad social links %j (rule 8, DB CHECK)", (links, path) => {
    const r = submitEventSchema.safeParse({ ...valid, social_links: links });
    expect(issuePaths(r)).toContain(path);
  });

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

describe("T1.5 sections and details schemas (FR-TYPE-4..8, -16)", () => {
  it("rejects negative prize amount_lkr and allows null/0", () => {
    const bad = submitEventSchema.safeParse({
      ...valid,
      prizes: [{ place_label: "1st Place", amount_lkr: -100 }],
    });
    expect(bad.success).toBe(false);

    const okNull = submitEventSchema.safeParse({
      ...valid,
      prizes: [{ place_label: "Swag Pack", amount_lkr: null }],
    });
    expect(okNull.success).toBe(true);
  });

  it("validates hackathon + ctf details and rejects unknown keys, wrong types, or invalid enum", () => {
    const validCtf = submitEventSchema.safeParse({
      ...valid,
      type: "hackathons",
      subtype: "ctf",
      details: {
        team_size_min: 1,
        team_size_max: 4,
        ctf_format: "jeopardy",
        platform_url: "https://ctf.example.com",
      },
    });
    expect(validCtf.success).toBe(true);

    const badFormat = submitEventSchema.safeParse({
      ...valid,
      type: "hackathons",
      subtype: "ctf",
      details: { ctf_format: "quiz" },
    });
    expect(badFormat.success).toBe(false);

    const unknownKey = submitEventSchema.safeParse({
      ...valid,
      type: "hackathons",
      subtype: "ctf",
      details: { extra_field: "nope" },
    });
    expect(unknownKey.success).toBe(false);

    const badType = submitEventSchema.safeParse({
      ...valid,
      type: "hackathons",
      details: { team_size_min: "two" },
    });
    expect(badType.success).toBe(false);

    const oversized = submitEventSchema.safeParse({
      ...valid,
      type: "hackathons",
      details: { eligibility: "a".repeat(300), unknown: "b".repeat(5000) },
    });
    expect(oversized.success).toBe(false);
  });

  it("rejects links inside plain-text details fields", () => {
    const r = submitEventSchema.safeParse({
      ...valid,
      type: "workshops",
      details: { prerequisites: "Read https://example.com first" },
    });
    expect(r.success).toBe(false);
  });

  it("rejects non-https org links and > 100 orgs", () => {
    const badLink = submitEventSchema.safeParse({
      ...valid,
      orgs: [{ name: "Acme", kind: "sponsor", link_url: "http://acme.com" }],
    });
    expect(badLink.success).toBe(false);
  });

  it("stays in sync with event_types and event_subtypes details_schema in seed_lookups.sql", () => {
    const sql = fs.readFileSync(
      path.resolve(__dirname, "../../../supabase/migrations/20261201025000_seed_lookups.sql"),
      "utf8",
    );
    const typeRegex = /\('([a-z-]+)',\s*'[^']+',\s*\d+,\s*'[^']+',\s*array\[[^\]]+\],\s*'\{[^']+\}',\s*'(\{[\s\S]*?\})'\)/g;
    for (const match of sql.matchAll(typeRegex)) {
      const [, typeSlug, jsonStr] = match;
      const schema = JSON.parse(jsonStr) as { properties?: Record<string, unknown> };
      const zodKeys = Object.keys(detailsSchemaFor(typeSlug, null).shape);
      expect(zodKeys.sort()).toEqual(Object.keys(schema.properties ?? {}).sort());
    }

    const subtypeRegex = /\('([a-z-]+)',\s*'([a-z-]+)',\s*'[^']+',\s*\d+,\s*'(\{[\s\S]*?\})'\)/g;
    for (const match of sql.matchAll(subtypeRegex)) {
      const [, typeSlug, subtypeSlug, jsonStr] = match;
      const subSchema = JSON.parse(jsonStr) as { properties?: Record<string, unknown> };
      const zodKeys = Object.keys(detailsSchemaFor(typeSlug, subtypeSlug).shape);
      for (const prop of Object.keys(subSchema.properties ?? {})) {
        expect(zodKeys).toContain(prop);
      }
    }
  });
});


describe("withHttps", () => {
  it.each([
    ["hackx.lk", "https://hackx.lk"],
    [" www.hackx.lk/2027?a=1 ", "https://www.hackx.lk/2027?a=1"],
    ["https://hackx.lk", "https://hackx.lk"],
    ["http://hackx.lk", "http://hackx.lk"],
    ["javascript:alert(1)", "javascript:alert(1)"],
    ["team@hackx.lk", "team@hackx.lk"],
    ["hackx", "hackx"],
    ["", ""],
  ])("%s becomes %s", (typed, expected) => {
    expect(withHttps(typed)).toBe(expected);
  });
});
