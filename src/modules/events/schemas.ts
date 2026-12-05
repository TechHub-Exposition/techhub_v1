import { z } from "zod";

/* ------------------------------------------------------------------ */
/*  Submit event schema (FR-VER-2)                                    */
/* ------------------------------------------------------------------ */

export const submitEventSchema = z.object({
  type: z.string().min(1),
  subtype: z.string().optional().or(z.literal("")),
  topics: z.array(z.string()).min(1).max(3),
  title: z.string().trim().min(5).max(120),
  summary: z.string().trim().min(20).max(300),
  description_md: z.string().optional().or(z.literal("")),
  starts_at: z.string().datetime(),
  ends_at: z.string().datetime(),
  mode: z.enum(["in_person", "online", "hybrid"]),
  venue_name: z.string().trim().min(1).max(120).optional().or(z.literal("")),
  address: z.string().trim().max(300).optional().or(z.literal("")),
  city: z.string().trim().optional().or(z.literal("")),
  online_url: z.string().url().optional().or(z.literal("")),
  registration_mode: z.enum(["url", "none"]),
  registration_url: z.string().url().optional().or(z.literal("")),
  price_lkr: z.number().int().nonnegative().optional().or(z.literal(null)),
  capacity: z.number().int().min(1).max(100000).optional().or(z.literal(null)),
  tags: z.array(z.string()).max(5).optional(),
  details: z.record(z.string(), z.unknown()).optional(),
  cover_path: z.string().optional().or(z.literal("")),
  host_page_id: z.string().uuid().optional().or(z.literal(null)),
  host_page_suggestion: z.string().trim().max(120).optional().or(z.literal("")),
  host_institution_id: z.string().uuid().optional().or(z.literal(null)),
});

export type SubmitEventInput = z.infer<typeof submitEventSchema>;

/* ------------------------------------------------------------------ */
/*  Edit event schema (FR-VER-3)                                      */
/* ------------------------------------------------------------------ */

export const editEventSchema = z.object({
  eventId: z.string().uuid(),
  type: z.string().min(1).optional(),
  subtype: z.string().optional().or(z.literal("")),
  topics: z.array(z.string()).min(1).max(3).optional(),
  title: z.string().trim().min(5).max(120).optional(),
  summary: z.string().trim().min(20).max(300).optional(),
  description_md: z.string().optional().or(z.literal("")),
  starts_at: z.string().datetime().optional(),
  ends_at: z.string().datetime().optional(),
  mode: z.enum(["in_person", "online", "hybrid"]).optional(),
  venue_name: z.string().trim().min(1).max(120).optional().or(z.literal("")),
  address: z.string().trim().max(300).optional().or(z.literal("")),
  city: z.string().trim().optional().or(z.literal("")),
  online_url: z.string().url().optional().or(z.literal("")),
  registration_mode: z.enum(["url", "none"]).optional(),
  registration_url: z.string().url().optional().or(z.literal("")),
  price_lkr: z.number().int().nonnegative().optional().or(z.literal(null)),
  capacity: z.number().int().min(1).max(100000).optional().or(z.literal(null)),
  tags: z.array(z.string()).max(5).optional(),
  details: z.record(z.string(), z.unknown()).optional(),
  cover_path: z.string().optional().or(z.literal("")),
  host_page_id: z.string().uuid().optional().or(z.literal(null)),
  host_page_suggestion: z.string().trim().max(120).optional().or(z.literal("")),
  host_institution_id: z.string().uuid().optional().or(z.literal(null)),
});

export type EditEventInput = z.infer<typeof editEventSchema>;

/* ------------------------------------------------------------------ */
/*  Shared ActionResult type                                          */
/* ------------------------------------------------------------------ */

export type ActionResult<T = void> =
  | (T extends void ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string };