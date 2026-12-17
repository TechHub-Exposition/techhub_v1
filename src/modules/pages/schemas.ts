import { z } from "zod";
import { isSafeHttpsUrl } from "@/lib/safe-url";

export const PAGE_TYPES = ["university_club", "company", "community", "event_series"] as const;
export type PageType = (typeof PAGE_TYPES)[number];

const HANDLE_RE = /^[a-z0-9_]{3,30}$/;
const LINK_KEYS = ["website", "linkedin", "facebook", "instagram", "x", "youtube", "github"] as const;

const httpsUrlOrEmpty = z
  .string()
  .trim()
  .max(300)
  .optional()
  .or(z.literal(""))
  .refine((v) => !v || isSafeHttpsUrl(v), "must be a full https:// link");

export const MAX_CREATE_ADMINS = 5;

/** Fields a page creator may set. Never `status`, `created_by`, `verified`, `institution_id` (P0 rule 6). */
export const createPageSchema = z.object({
  turnstileToken: z.string().min(1),
  name: z.string().trim().min(2, "must be 2 to 80 characters").max(80, "must be 2 to 80 characters"),
  handle: z
    .string()
    .trim()
    .toLowerCase()
    .regex(HANDLE_RE, "3 to 30 characters: lowercase letters, numbers and _"),
  type: z.enum(PAGE_TYPES),
  description: z.string().trim().min(1, "required").max(300, "must be 300 characters or fewer"),
  logo_path: z.string().min(1, "required"),
  links: z
    .object({
      website: httpsUrlOrEmpty,
      linkedin: httpsUrlOrEmpty,
      facebook: httpsUrlOrEmpty,
      instagram: httpsUrlOrEmpty,
      x: httpsUrlOrEmpty,
      youtube: httpsUrlOrEmpty,
      github: httpsUrlOrEmpty,
    })
    .partial()
    .optional(),
  contact_email: z.email().max(254).optional().or(z.literal("")),
  city: z.string().trim().max(60).optional().or(z.literal("")),
  /** FR-PAGE-7: optional page admins added by @handle right after the page is created. */
  admins: z
    .array(
      z
        .string()
        .trim()
        .toLowerCase()
        .transform((v) => v.replace(/^@/, ""))
        .pipe(z.string().regex(/^[a-z0-9_]{3,30}$/, "3 to 30 characters: lowercase letters, numbers and _")),
    )
    .max(MAX_CREATE_ADMINS, `at most ${MAX_CREATE_ADMINS} admins`)
    .optional(),
});
export type CreatePageInput = z.input<typeof createPageSchema>;
export { LINK_KEYS as PAGE_LINK_KEYS };

/**
 * FR-PAGE-3, FR-PAGE-4: the fields a page owner (or a Techhub admin) edits. Same rules as create,
 * plus the optional banner. Never `status`, `institution_id`, `verified` or members (P0 rule 6):
 * column grants block them and the update trigger sends identity changes back to review.
 */
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** Same shape as private.is_storage_path(); new uploads go to page-logos/<uid>/<uuid>.webp. */
const STORAGE_PATH_RE = new RegExp(`^[a-z0-9-]{3,40}/${UUID}/${UUID}\\.(webp|png|jpg|jpeg)$`);
const storagePathOrEmpty = z
  .string()
  .regex(STORAGE_PATH_RE, "must be an uploaded image")
  .optional()
  .or(z.literal(""));

export const updatePageSchema = createPageSchema.omit({ turnstileToken: true, admins: true }).extend({
  pageId: z.uuid(),
  /** Required once a page has a logo (FR-PAGE-2); the action rejects clearing it. */
  logo_path: storagePathOrEmpty,
  banner_path: storagePathOrEmpty,
});
export type UpdatePageInput = z.input<typeof updatePageSchema>;

/* ------------------------------------------------------------------ */
/*  Shared ActionResult type (mirrors src/modules/events/schemas.ts)  */
/* ------------------------------------------------------------------ */

export type ActionResult<T = void> =
  | (T extends void ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string; field?: string };
