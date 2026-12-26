import { describe, expect, it } from "vitest";
import { draftKey, hasContent, parseDraft } from "./submit-draft";

const defaults = {
  type: "",
  title: "",
  summary: "",
  description_md: "",
  cover_path: "",
  topics: [] as string[],
  people: [] as { name: string; photo_path?: string }[],
  orgs: [] as { name: string; logo_path?: string }[],
};
const now = Date.parse("2026-12-27T06:00:00Z");
const hours = (n: number) => n * 3_600_000;
const store = (form: Record<string, unknown>, ageHours = 1, startedHours = ageHours) =>
  JSON.stringify({ form, savedAt: now - hours(ageHours), startedAt: now - hours(startedHours) });

describe("submit draft (FR-SUB-14)", () => {
  it("keeps drafts apart per account", () => {
    expect(draftKey("a")).not.toBe(draftKey("b"));
  });

  it("restores typed fields over the defaults", () => {
    const draft = parseDraft(store({ type: "hackathons", title: "HackX", topics: ["ai-ml"] }), defaults, now);
    expect(draft?.form).toEqual({ ...defaults, type: "hackathons", title: "HackX", topics: ["ai-ml"] });
    expect(draft?.uploadsDropped).toBe(false);
  });

  it("ignores missing, broken, empty and week-old drafts", () => {
    expect(parseDraft(null, defaults, now)).toBeNull();
    expect(parseDraft("{oops", defaults, now)).toBeNull();
    expect(parseDraft("null", defaults, now)).toBeNull();
    expect(parseDraft(store({ type: "hackathons" }), defaults, now)).toBeNull();
    expect(parseDraft(store({ title: "HackX" }, 24 * 7), defaults, now)).toBeNull();
    expect(hasContent({ ...defaults, title: "  " })).toBe(false);
  });

  it("drops unknown fields and values of the wrong kind", () => {
    const draft = parseDraft(store({ title: "HackX", topics: "ai-ml", people: {}, status: "approved" }), defaults, now);
    expect(draft?.form).toEqual({ ...defaults, title: "HackX" });
  });

  it("drops uploads the weekly cleanup may have deleted", () => {
    const form = { title: "HackX", cover_path: "event-covers/u/c.webp", people: [{ name: "N", photo_path: "p" }], orgs: [{ name: "O", logo_path: "l" }] };
    expect(parseDraft(store(form, 1, 20), defaults, now)?.form.cover_path).toBe("event-covers/u/c.webp");
    const old = parseDraft(store(form, 1, 30), defaults, now);
    expect(old?.uploadsDropped).toBe(true);
    expect(old?.form).toMatchObject({ cover_path: "", people: [{ name: "N", photo_path: "" }], orgs: [{ name: "O", logo_path: "" }] });
    expect(old?.startedAt).toBe(now);
  });
});
