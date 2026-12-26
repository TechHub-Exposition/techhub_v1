import { z } from "zod";
import { postgresId } from "@/lib/postgres-id";
import { validateEventDetails } from "./details-schema";
import { crossFieldIssues, eventFields, httpsUrl, isoDateTime } from "./field-rules";
import { KEY_DATE_KINDS, MAX_KEY_DATES } from "./key-dates";

const uuidOrNull = z.uuid().nullable().optional();
const storagePath = z
  .string()
  .trim()
  .regex(/^event-covers\/[0-9a-f-]+\/[0-9a-f-]+\.webp$/i, "invalid image path")
  .optional()
  .or(z.literal(""));

/* ------------------------------------------------------------------ */
/*  Section schemas (FR-TYPE-2..6, FR-TYPE-9): People, Schedule,      */
/*  Organisations, Prizes, FAQ/rules.                                 */
/* ------------------------------------------------------------------ */

const clientKey = z.string().min(1).max(64).optional();

const personSchema = z.object({
  id: clientKey,
  name: z.string().trim().min(1, "required").max(80, "must be 80 characters or fewer"),
  role: z.enum(["speaker", "instructor", "judge", "mentor", "panelist", "host"]),
  title: z.string().trim().max(80, "must be 80 characters or fewer").optional().or(z.literal("")),
  photo_path: storagePath,
  link_url: httpsUrl().optional().or(z.literal("")),
  consent: z.boolean(),
});

const scheduleItemSchema = z.object({
  id: clientKey,
  starts_at: isoDateTime(),
  ends_at: isoDateTime().optional().or(z.literal("")),
  title: z.string().trim().min(1, "required").max(120, "must be 120 characters or fewer"),
  description: z.string().trim().max(500, "must be 500 characters or fewer").optional().or(z.literal("")),
  track: z.string().trim().max(40, "must be 40 characters or fewer").optional().or(z.literal("")),
  person_ids: z.array(z.string().min(1).max(64)).max(20).optional(),
});

const orgSchema = z.object({
  id: clientKey,
  name: z.string().trim().min(1, "required").max(80, "must be 80 characters or fewer"),
  kind: z.enum(["sponsor", "partner", "exhibitor"]),
  tier_label: z.string().trim().max(24, "must be 24 characters or fewer").optional().or(z.literal("")),
  logo_path: storagePath,
  link_url: httpsUrl().optional().or(z.literal("")),
  booth: z.string().trim().max(40, "must be 40 characters or fewer").optional().or(z.literal("")),
  slot_starts_at: isoDateTime().optional().or(z.literal("")),
});

const prizeSchema = z.object({
  id: clientKey,
  place_label: z.string().trim().min(1, "required").max(40, "must be 40 characters or fewer"),
  amount_lkr: z.number().int().min(0, "must be 0 or greater").nullable().optional(),
  description: z.string().trim().max(300, "must be 300 characters or fewer").optional().or(z.literal("")),
});

const faqSchema = z.object({
  id: clientKey,
  kind: z.enum(["faq", "rule"]),
  question: z.string().trim().min(1, "required").max(200, "must be 200 characters or fewer"),
  answer: z.string().trim().max(1000, "must be 1000 characters or fewer").optional().or(z.literal("")),
});

/** FR-TYPE-18. The DB has the same limits, and sets the main event's date itself. */
const keyDateSchema = z.object({
  id: clientKey,
  kind: z.enum(KEY_DATE_KINDS),
  title: z
    .string()
    .trim()
    .min(1, "required")
    .max(60, "must be 60 characters or fewer")
    .refine((v) => !/(?:https?:\/\/|javascript:|www\.)/i.test(v), "links are not allowed"),
  at: isoDateTime(),
  has_time: z.boolean(),
});
const keyDatesSchema = z
  .array(keyDateSchema)
  .max(MAX_KEY_DATES)
  .refine((rows) => {
    const single = rows.map((r) => r.kind).filter((k) => k !== "deadline" && k !== "other");
    return new Set(single).size === single.length;
  }, "at most one of each registration date and one main event")
  .optional();

const YEAR_MS = 365 * 86_400_000;
function addKeyDateRangeIssues(
  d: { starts_at?: string; ends_at?: string; key_dates?: KeyDateInput[] },
  ctx: z.RefinementCtx,
): void {
  if (!d.starts_at || !d.ends_at) return;
  const min = Date.parse(d.starts_at) - YEAR_MS;
  const max = Date.parse(d.ends_at) + YEAR_MS;
  d.key_dates?.forEach((row, i) => {
    const at = Date.parse(row.at);
    if (at < min || at > max) {
      ctx.addIssue({ code: "custom", path: ["key_dates", i, "at"], message: "must be within a year of the event" });
    }
  });
}

export type KeyDateInput = z.infer<typeof keyDateSchema>;
export type PersonInput = z.infer<typeof personSchema>;
export type ScheduleItemInput = z.infer<typeof scheduleItemSchema>;
export type OrgInput = z.infer<typeof orgSchema>;
export type PrizeInput = z.infer<typeof prizeSchema>;
export type FaqInput = z.infer<typeof faqSchema>;

/** Fields a submitter may set. Never `status`, `submitted_by`, `auto_approved` (P0 rule 6). */
const eventInputShape = {
  ...eventFields,
  tags: eventFields.tags.optional(),
  details: z.record(z.string(), z.unknown()).optional(),
  cover_path: z.string().optional().or(z.literal("")),
  host_page_id: uuidOrNull,
  host_institution_id: uuidOrNull,
};

/** Report cross-field DB constraints as field issues instead of a generic insert failure. */
function addCrossFieldIssues(
  data: Parameters<typeof crossFieldIssues>[0],
  ctx: z.RefinementCtx,
): void {
  for (const issue of crossFieldIssues(data)) {
    ctx.addIssue({ code: "custom", path: [issue.path], message: issue.message });
  }
}

/* ------------------------------------------------------------------ */
/*  Submit event schema (FR-SUB-1, FR-VER-2)                          */
/* ------------------------------------------------------------------ */

export const submitEventSchema = z
  .object({
    ...eventInputShape,
    turnstileToken: z.string().min(1),
    submitter_note: z.string().trim().max(1000).optional().or(z.literal("")),
    people: z.array(personSchema).max(50).optional(),
    schedule: z.array(scheduleItemSchema).max(100).optional(),
    orgs: z.array(orgSchema).max(100).optional(),
    prizes: z.array(prizeSchema).max(20).optional(),
    faqs: z.array(faqSchema).max(30).optional(),
    key_dates: keyDatesSchema,
  })
  .superRefine((d, ctx) => {
    // On a new event an omitted field is empty, so every cross-field rule applies.
    addCrossFieldIssues(
      {
        ...d,
        venue_name: d.venue_name ?? null,
        city: d.city ?? null,
        registration_url: d.registration_url ?? null,
      },
      ctx,
    );
    addKeyDateRangeIssues(d, ctx);
    if (d.details !== undefined) {
      const check = validateEventDetails(d.type, d.subtype, d.details);
      if (!check.ok) {
        ctx.addIssue({ code: "custom", path: ["details"], message: check.message });
      }
    }
    // FR-TYPE-13: consent required for each person
    if (d.people) {
      d.people.forEach((p, i) => {
        if (!p.consent) {
          ctx.addIssue({
            code: "custom",
            path: ["people", i, "consent"],
            message: "must confirm consent",
          });
        }
      });
    }
  });

export type SubmitEventInput = z.input<typeof submitEventSchema>;

/* ------------------------------------------------------------------ */
/*  Edit event schema (FR-SUB-8, FR-VER-3)                            */
/* ------------------------------------------------------------------ */

/**
 * Every field optional. Cross-field rules run only on the fields sent together; the DB checks the
 * merged row.
 */
export const editEventSchema = z
  .object({
    eventId: postgresId,
    ...z.object(eventInputShape).partial().shape,
    people: z.array(personSchema).max(50).optional(),
    schedule: z.array(scheduleItemSchema).max(100).optional(),
    orgs: z.array(orgSchema).max(100).optional(),
    prizes: z.array(prizeSchema).max(20).optional(),
    faqs: z.array(faqSchema).max(30).optional(),
    key_dates: keyDatesSchema,
  })
  .superRefine((d, ctx) => {
    addCrossFieldIssues(d, ctx);
    addKeyDateRangeIssues(d, ctx);
    if (d.people) {
      d.people.forEach((p, i) => {
        if (!p.consent) {
          ctx.addIssue({
            code: "custom",
            path: ["people", i, "consent"],
            message: "must confirm consent",
          });
        }
      });
    }
  });

export type EditEventInput = z.input<typeof editEventSchema>;

/* ------------------------------------------------------------------ */
/*  Cancel event schema (FR-SUB-9)                                    */
/* ------------------------------------------------------------------ */

export const cancelEventSchema = z.object({ eventId: postgresId });

export type CancelEventInput = z.input<typeof cancelEventSchema>;

/* ------------------------------------------------------------------ */
/*  Shared ActionResult type                                          */
/* ------------------------------------------------------------------ */

export type ActionResult<T = void> =
  | (T extends void ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string; field?: string };
