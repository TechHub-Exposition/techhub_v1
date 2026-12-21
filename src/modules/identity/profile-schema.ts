/**
 * Validation for /me and onboarding (FR-PRO-3, FR-PRO-4, FR-AUTH-9, NFR-PRIV-5). Pure: no server or
 * client imports, so the Server Actions, the forms and the tests share it.
 *
 * Every rule here mirrors a CHECK or trigger in supabase/migrations/20261201030000_profiles.sql.
 * The database is the boundary (AGENTS.md rule 1); these checks only give a clear message first.
 */
import { z } from "zod";
import { messages } from "@/lib/messages/en";
import { HANDLE_RE } from "./profile-format";

const m = messages.profileForm.errors;

export const PROFILE_ROLES = ["student", "professional", "organiser", "other"] as const;
export type ProfileRole = (typeof PROFILE_ROLES)[number];

/** Mirrors private.is_reserved_display_name (FR-AUTH-9). */
const RESERVED_NAME_RE = /(admin|techhub|exposition|moderator)/i;
const RESERVED_MARK_RE = /[✓✔☑✅]/u;
export function isReservedDisplayName(name: string): boolean {
  return RESERVED_NAME_RE.test(name) || RESERVED_MARK_RE.test(name);
}

/** Mirrors the profiles.links CHECK. */
export const LINKEDIN_RE = /^https:\/\/(www\.)?linkedin\.com\/in\/[A-Za-z0-9_%-]{1,100}\/?$/;
export const GITHUB_RE = /^https:\/\/github\.com\/[A-Za-z0-9-]{1,39}\/?$/;
/** Mirrors private.is_https_url(url, 300). */
const WEBSITE_RE = /^https:\/\/[^\s<>"'\\]+$/;
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Postgres char_length counts code points; String.length counts UTF-16 units. */
const codePoints = (s: string) => Array.from(s).length;

/** Trimmed text; empty becomes null so users can clear any optional field (NFR-PRIV-5). */
const optionalText = (max: number, tooLong: string) =>
  z
    .string()
    .transform((s) => s.trim())
    .refine((s) => codePoints(s) <= max, tooLong)
    .transform((s) => (s === "" ? null : s));

const optionalUrl = (valid: (s: string) => boolean, invalid: string) =>
  z
    .string()
    .transform((s) => s.trim())
    .refine((s) => s === "" || valid(s), invalid)
    .transform((s) => (s === "" ? null : s));

const handleSchema = z
  .string()
  .transform((s) => s.trim().toLowerCase())
  .refine((s) => HANDLE_RE.test(s), m.handleFormat);

const roleSchema = z
  .string()
  .refine((s) => s === "" || (PROFILE_ROLES as readonly string[]).includes(s), m.invalid)
  .transform((s) => (s === "" ? null : (s as ProfileRole)));

const citySchema = z
  .string()
  .refine((s) => s === "" || (s.length <= 40 && SLUG_RE.test(s)), m.invalid)
  .transform((s) => (s === "" ? null : s));

/** Matches the profile_private.interests CHECK (at most 13) and the trigger's dedupe. */
const interestsSchema = z
  .array(z.string().refine((s) => s.length <= 40 && SLUG_RE.test(s), m.invalid))
  .transform((a) => [...new Set(a)].sort())
  .refine((a) => a.length <= 13, m.tooManyInterests);

/**
 * FR-INST-3: the institution picker. A listed institution's id, "" for none, or OTHER_INSTITUTION
 * with a typed name that goes to institution_requests. The institution itself stays empty until an
 * admin accepts the request (resolve_institution_request sets it).
 */
export const OTHER_INSTITUTION = "other";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const institutionChoice = z
  .string()
  .refine((s) => s === "" || s === OTHER_INSTITUTION || UUID_RE.test(s), m.invalid);
/** Mirrors the institution_requests.name CHECK (2 to 120 after trim). */
const institutionRequestName = z.string().transform((s) => s.trim());

type InstitutionInput = { institution: string; institutionRequest: string };
type InstitutionOutput = { institutionId: string | null; institutionRequest: string | null };

function institutionResult<T extends InstitutionInput>(
  v: T,
  ctx: z.RefinementCtx,
): Omit<T, keyof InstitutionInput> & InstitutionOutput {
  const { institution, institutionRequest, ...rest } = v;
  if (institution === OTHER_INSTITUTION) {
    const n = codePoints(institutionRequest);
    if (n < 2 || n > 120) {
      ctx.addIssue({ code: "custom", path: ["institutionRequest"], message: m.institutionRequestLength });
      return z.NEVER;
    }
    return { ...rest, institutionId: null, institutionRequest };
  }
  return { ...rest, institutionId: institution === "" ? null : institution, institutionRequest: null };
}

const checkbox = z
  .union([z.literal("on"), z.null()])
  .transform((v) => v === "on");

export const profileFormSchema = z.object({
  displayName: z
    .string()
    .transform((s) => s.trim())
    .refine((s) => codePoints(s) >= 1 && codePoints(s) <= 80, m.displayNameLength)
    .refine((s) => !isReservedDisplayName(s), m.reservedName),
  handle: handleSchema,
  role: roleSchema,
  bio: optionalText(160, m.bioTooLong),
  organisation: optionalText(80, m.organisationTooLong),
  linkedin: optionalUrl((s) => LINKEDIN_RE.test(s), m.linkedin),
  github: optionalUrl((s) => GITHUB_RE.test(s), m.github),
  website: optionalUrl((s) => WEBSITE_RE.test(s) && codePoints(s) <= 300, m.website),
  city: citySchema,
  interests: interestsSchema,
  institution: institutionChoice,
  institutionRequest: institutionRequestName,
  showInstitution: checkbox,
  showGoing: checkbox,
  showInterested: checkbox,
  notifyReminders: checkbox,
}).transform(institutionResult);
export type ProfileFormInput = z.output<typeof profileFormSchema>;

export const onboardingSchema = z.object({
  intent: z.enum(["continue", "skip"]),
  // NFR-PRIV-6 / OI-13: the one required field, for Continue and Skip alike.
  ageConfirmed: z.literal("on", { error: m.ageRequired }),
  handle: handleSchema,
  role: roleSchema,
  city: citySchema,
  interests: interestsSchema,
  institution: institutionChoice,
  institutionRequest: institutionRequestName,
}).transform(institutionResult);
export type OnboardingInput = z.output<typeof onboardingSchema>;

/** FormData → plain object for the schemas above. Missing text fields become "". */
export function profileFormFields(form: FormData) {
  const text = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : "";
  };
  return {
    displayName: text("displayName"),
    handle: text("handle"),
    role: text("role"),
    bio: text("bio"),
    organisation: text("organisation"),
    linkedin: text("linkedin"),
    github: text("github"),
    website: text("website"),
    city: text("city"),
    interests: form.getAll("interests").filter((v): v is string => typeof v === "string"),
    institution: text("institution"),
    institutionRequest: text("institutionRequest"),
    showInstitution: form.get("showInstitution") === "on" ? "on" : null,
    showGoing: form.get("showGoing") === "on" ? "on" : null,
    showInterested: form.get("showInterested") === "on" ? "on" : null,
    notifyReminders: form.get("notifyReminders") === "on" ? "on" : null,
  };
}

export function onboardingFields(form: FormData) {
  const all = profileFormFields(form);
  return {
    intent: form.get("intent"),
    ageConfirmed: form.get("ageConfirmed"),
    handle: all.handle,
    role: all.role,
    city: all.city,
    interests: all.interests,
    institution: all.institution,
    institutionRequest: all.institutionRequest,
  };
}

/** The links jsonb, without empty keys (the CHECK allows only these three). */
export function linksObject(input: Pick<ProfileFormInput, "linkedin" | "github" | "website">) {
  const out: Record<string, string> = {};
  if (input.linkedin) out.linkedin = input.linkedin;
  if (input.github) out.github = input.github;
  if (input.website) out.website = input.website;
  return out;
}

/** Errors from inserting an institution request (FR-INST-3: 3 per user per day, DB-enforced). */
export function mapInstitutionRequestDbError(err: { code?: string; message?: string }): {
  field: string;
  message: string;
} {
  const msg = err.message ?? "";
  if (msg.includes("rate_limited")) return { field: "institutionRequest", message: m.institutionRequestRateLimited };
  if (err.code === "23514") return { field: "institutionRequest", message: m.institutionRequestLength };
  return { field: "institutionRequest", message: messages.errors.generic };
}

export type FieldErrors = Partial<Record<string, string>>;

/** First message per field, for inline errors. */
export function fieldErrorsOf(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}

/**
 * Maps a Postgres/PostgREST error from a profile write to a message and, where known, the field.
 * Codes and messages come from private.profiles_before_update and the table constraints.
 */
export function mapProfileDbError(err: { code?: string; message?: string; details?: string }): {
  field?: string;
  message: string;
} {
  const msg = err.message ?? "";
  if (msg.includes("reserved_name")) return { field: "displayName", message: m.reservedName };
  if (msg.includes("reserved_handle")) return { field: "handle", message: m.reservedHandle };
  if (msg.includes("rate_limited")) return { field: "handle", message: m.handleRateLimited };
  if (msg.includes("unknown_topic")) return { field: "interests", message: m.invalid };
  if (err.code === "23505") return { field: "handle", message: m.handleTaken };
  // profile_private.institution_id FK: the institution was removed or merged since the page loaded.
  if (err.code === "23503" && (err.message ?? "").includes("institution")) {
    return { field: "institution", message: m.invalid };
  }
  if (err.code === "23514" || err.code === "23503" || err.code === "22023") return { message: m.invalid };
  return { message: messages.errors.generic };
}
