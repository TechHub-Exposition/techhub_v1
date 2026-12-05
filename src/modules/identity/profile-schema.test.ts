import { describe, expect, it } from "vitest";
import { messages } from "@/lib/messages/en";
import {
  isReservedDisplayName,
  linksObject,
  mapProfileDbError,
  onboardingFields,
  onboardingSchema,
  profileFormFields,
  profileFormSchema,
} from "./profile-schema";

const e = messages.profileForm.errors;

function form(entries: Record<string, string | string[]>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) for (const x of [v].flat()) f.append(k, x);
  return f;
}

const valid = {
  displayName: "  Nimali Perera ",
  handle: "Nimali_01",
  role: "student",
  bio: "",
  organisation: "",
  linkedin: "",
  github: "",
  website: "",
  city: "",
};

describe("profileFormSchema (FR-PRO-4)", () => {
  it("normalises and clears optional fields", () => {
    const r = profileFormSchema.parse(profileFormFields(form({ ...valid, interests: ["web", "ai-ml", "web"] })));
    expect(r).toMatchObject({
      displayName: "Nimali Perera",
      handle: "nimali_01",
      role: "student",
      bio: null,
      organisation: null,
      city: null,
      interests: ["ai-ml", "web"],
      showGoing: false,
    });
    expect(linksObject(r)).toEqual({});
  });

  it("rejects a LinkedIn link outside linkedin.com/in/ (acceptance)", () => {
    for (const bad of ["https://evil.example/in/bob", "https://linkedin.com/company/x", "http://linkedin.com/in/bob"]) {
      const r = profileFormSchema.safeParse(profileFormFields(form({ ...valid, linkedin: bad })));
      expect(r.success).toBe(false);
      expect(r.error?.issues[0].message).toBe(e.linkedin);
    }
    const ok = profileFormSchema.parse(profileFormFields(form({ ...valid, linkedin: "https://www.linkedin.com/in/bob" })));
    expect(linksObject(ok)).toEqual({ linkedin: "https://www.linkedin.com/in/bob" });
  });

  it("only allows https:// websites and github.com profiles", () => {
    expect(profileFormSchema.safeParse(profileFormFields(form({ ...valid, website: "javascript:alert(1)" }))).success).toBe(false);
    expect(profileFormSchema.safeParse(profileFormFields(form({ ...valid, website: "http://x.lk" }))).success).toBe(false);
    expect(profileFormSchema.safeParse(profileFormFields(form({ ...valid, github: "https://gitlab.com/x" }))).success).toBe(false);
  });

  it("rejects \"Techhub Admin\" with a clear message (FR-AUTH-9)", () => {
    const r = profileFormSchema.safeParse(profileFormFields(form({ ...valid, displayName: "Techhub Admin" })));
    expect(r.error?.issues[0].message).toBe(e.reservedName);
    for (const n of ["Kasun ✓", "exposition team", "MODERATOR"]) expect(isReservedDisplayName(n)).toBe(true);
    expect(isReservedDisplayName("Kasun")).toBe(false);
  });

  it("counts length like Postgres (code points)", () => {
    expect(profileFormSchema.safeParse(profileFormFields(form({ ...valid, bio: "😀".repeat(160) }))).success).toBe(true);
    expect(profileFormSchema.safeParse(profileFormFields(form({ ...valid, bio: "a".repeat(161) }))).success).toBe(false);
  });

  it("does not accept an unknown role or too many interests", () => {
    expect(profileFormSchema.safeParse(profileFormFields(form({ ...valid, role: "admin" }))).success).toBe(false);
    const many = Array.from({ length: 14 }, (_, i) => `t${i}`);
    expect(profileFormSchema.safeParse(profileFormFields(form({ ...valid, interests: many }))).success).toBe(false);
  });
});

describe("onboardingSchema (FR-PRO-3, NFR-PRIV-6)", () => {
  it("requires the age confirmation, for Skip too", () => {
    const r = onboardingSchema.safeParse(onboardingFields(form({ intent: "skip", handle: "abc" })));
    expect(r.error?.issues[0].message).toBe(e.ageRequired);
    expect(onboardingSchema.safeParse(onboardingFields(form({ intent: "skip", handle: "abc", ageConfirmed: "on" }))).success).toBe(true);
  });
});

describe("mapProfileDbError", () => {
  it("maps trigger and constraint errors to fields", () => {
    expect(mapProfileDbError({ code: "22023", message: "reserved_name" })).toEqual({ field: "displayName", message: e.reservedName });
    expect(mapProfileDbError({ code: "P0001", message: "rate_limited" })).toEqual({ field: "handle", message: e.handleRateLimited });
    expect(mapProfileDbError({ code: "23505", message: "duplicate key" })).toEqual({ field: "handle", message: e.handleTaken });
    expect(mapProfileDbError({ code: "XX000", message: "boom" })).toEqual({ message: messages.errors.generic });
  });
});
