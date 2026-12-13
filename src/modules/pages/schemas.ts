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
});
export type CreatePageInput = z.input<typeof createPageSchema>;
export { LINK_KEYS as PAGE_LINK_KEYS };

/* ------------------------------------------------------------------ */
/*  Shared ActionResult type (mirrors src/modules/events/schemas.ts)  */
/* ------------------------------------------------------------------ */

export type ActionResult<T = void> =
  | (T extends void ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string; field?: string };
