/**
 * Validation for admin institution management (FR-ADM-10). Pure: no server or client imports, so
 * the Server Actions and tests share it.
 *
 * Every rule mirrors a CHECK in supabase/migrations/20261201020000_lookups.sql. The database is
 * the boundary (AGENTS.md rule 1); these checks only give a clear message first.
 */
import { z } from "zod";
import { messages } from "@/lib/messages/en";

const m = messages.institutions.errors;

/** Mirrors the institutions.slug / .kind CHECKs. */
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const INSTITUTION_KINDS = ["university", "institute", "other"] as const;
export type InstitutionKind = (typeof INSTITUTION_KINDS)[number];

/** Postgres char_length counts code points; String.length counts UTF-16 units. */
const codePoints = (s: string) => Array.from(s).length;

/** Mirrors private.is_https_url(website, 300). */
const WEBSITE_RE = /^https:\/\/[^\s<>"'\\]+$/;

const optionalText = (max: number, tooLong: string) =>
  z
    .string()
    .transform((s) => s.trim())
    .refine((s) => codePoints(s) <= max, tooLong)
    .transform((s) => (s === "" ? null : s));

const slugSchema = z
  .string()
  .transform((s) => s.trim().toLowerCase())
  .refine((s) => s.length <= 80 && SLUG_RE.test(s), m.slugFormat);

const citySchema = z
  .string()
  .refine((s) => s === "" || (s.length <= 40 && SLUG_RE.test(s)), m.invalid)
  .transform((s) => (s === "" ? null : s));

export const institutionFormSchema = z.object({
  slug: slugSchema,
  name: z
    .string()
    .transform((s) => s.trim())
    .refine((s) => codePoints(s) >= 2 && codePoints(s) <= 120, m.nameLength),
  shortName: optionalText(20, m.shortNameTooLong),
  kind: z.enum(INSTITUTION_KINDS, { error: m.invalid }),
  city: citySchema,
  website: optionalText(300, m.website).refine((s) => s === null || WEBSITE_RE.test(s), m.website),
});
export type InstitutionFormInput = z.output<typeof institutionFormSchema>;

export const addInstitutionSchema = institutionFormSchema;
export type AddInstitutionInput = z.output<typeof addInstitutionSchema>;

export const updateInstitutionSchema = institutionFormSchema.extend({
  id: z.string().uuid(),
});
export type UpdateInstitutionInput = z.output<typeof updateInstitutionSchema>;

export const mergeInstitutionSchema = z
  .object({
    fromId: z.string().uuid(),
    toId: z.string().uuid(),
  })
  .refine((v) => v.fromId !== v.toId, { message: m.cannotMergeSame, path: ["toId"] });
export type MergeInstitutionInput = z.output<typeof mergeInstitutionSchema>;

export const resolveInstitutionRequestSchema = z.object({
  requestId: z.string().uuid(),
  action: z.enum(["accept", "decline"]),
  institutionId: z.string().uuid().optional(),
});
export type ResolveInstitutionRequestInput = z.output<typeof resolveInstitutionRequestSchema>;

export const institutionRequestSchema = z.object({
  name: z
    .string()
    .transform((s) => s.trim())
    .refine((s) => codePoints(s) >= 2 && codePoints(s) <= 120, m.nameLength),
});
export type InstitutionRequestInput = z.output<typeof institutionRequestSchema>;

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
 * Maps a Postgres/PostgREST error from an institution write/RPC to a message and, where known,
 * the field. Codes and messages come from the migration's triggers, CHECKs and RPCs.
 */
export function mapInstitutionError(err: { code?: string; message?: string }): {
  field?: string;
  message: string;
} {
  const msg = err.message ?? "";
  // 42501: require_admin()'s 'forbidden', or an RLS WITH CHECK rejecting a non-admin insert.
  if (err.code === "42501" || msg.includes("forbidden")) return { message: messages.errors.forbidden };
  if (msg.includes("not_found")) return { message: messages.errors.notFound };
  if (msg.includes("not_open")) return { message: m.requestNotOpen };
  if (msg.includes("rate_limited")) return { message: m.rateLimited };
  if (msg.includes("same_institution")) return { field: "toId", message: m.cannotMergeSame };
  if (msg.includes("invalid_action")) return { message: messages.errors.invalidInput };
  if (err.code === "23505") return { field: "slug", message: m.slugTaken };
  if (err.code === "23514" || err.code === "23503" || err.code === "22023") {
    return { message: messages.errors.invalidInput };
  }
  return { message: messages.errors.generic };
}
