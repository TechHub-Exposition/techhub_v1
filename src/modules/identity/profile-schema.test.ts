import { describe, expect, it } from "vitest";
import { messages } from "@/lib/messages/en";
import {
  isReservedDisplayName,
  linksObject,
  mapInstitutionRequestDbError,
  mapProfileDbError,
  OTHER_INSTITUTION,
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
      showInterested: false,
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

describe("institution picker (FR-INST-3)", () => {
  const uoc = "3f2c7f5e-8d1a-4c1e-9b7a-0a1b2c3d4e5f";

  it("saves a listed institution and the privacy switch, off by default", () => {
    expect(profileFormSchema.parse(profileFormFields(form(valid)))).toMatchObject({
      institutionId: null,
      institutionRequest: null,
      showInstitution: false,
    });
    const r = profileFormSchema.parse(profileFormFields(form({ ...valid, institution: uoc, showInstitution: "on" })));
    expect(r).toMatchObject({ institutionId: uoc, institutionRequest: null, showInstitution: true });
  });

  it("ignores a typed name unless Other is chosen", () => {
    const r = profileFormSchema.parse(profileFormFields(form({ ...valid, institution: uoc, institutionRequest: "X" })));
    expect(r.institutionRequest).toBeNull();
  });

  it("Other files a request and leaves the institution empty until accepted", () => {
    const r = profileFormSchema.parse(
      profileFormFields(form({ ...valid, institution: OTHER_INSTITUTION, institutionRequest: "  Horizon Campus " })),
    );
    expect(r).toMatchObject({ institutionId: null, institutionRequest: "Horizon Campus" });
  });

  it("Other needs a 2 to 120 character name", () => {
    for (const name of ["", " a ", "x".repeat(121)]) {
      const r = profileFormSchema.safeParse(
        profileFormFields(form({ ...valid, institution: OTHER_INSTITUTION, institutionRequest: name })),
      );
      expect(r.error?.issues[0]).toMatchObject({ path: ["institutionRequest"], message: e.institutionRequestLength });
    }
  });

  it("rejects anything that isn't an id, empty or Other", () => {
    expect(profileFormSchema.safeParse(profileFormFields(form({ ...valid, institution: "ucsc" }))).success).toBe(false);
  });

  it("onboarding: Continue takes an institution; Skip's institution is never written (action ignores it)", () => {
    const r = onboardingSchema.parse(
      onboardingFields(form({ intent: "continue", ageConfirmed: "on", handle: "abc", institution: uoc })),
    );
    expect(r.institutionId).toBe(uoc);
  });

  it("maps the 4th request in a day to the request field", () => {
    expect(mapInstitutionRequestDbError({ code: "P0001", message: "rate_limited" })).toEqual({
      field: "institutionRequest",
      message: e.institutionRequestRateLimited,
    });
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
