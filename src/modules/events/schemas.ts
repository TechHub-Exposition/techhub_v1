import { z } from "zod";
import { crossFieldIssues, eventFields, httpsUrl, isoDateTime } from "./field-rules";

const uuidOrNull = z.uuid().nullable().optional();

/* ------------------------------------------------------------------ */
/*  Section schemas (FR-TYPE-9, #26): People and Schedule only in T1 - */
/*  Organisations, Prizes and FAQ/rules are T1.5.                      */
/* ------------------------------------------------------------------ */

const clientKey = z.string().min(1).max(64).optional();

const personSchema = z.object({
  id: clientKey,
  name: z.string().trim().min(1, "required").max(80, "must be 80 characters or fewer"),
  role: z.enum(["speaker", "instructor", "judge", "mentor", "panelist", "host"]),
  title: z.string().trim().max(80, "must be 80 characters or fewer").optional().or(z.literal("")),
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

export type PersonInput = z.infer<typeof personSchema>;
export type ScheduleItemInput = z.infer<typeof scheduleItemSchema>;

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
    eventId: z.uuid(),
    ...z.object(eventInputShape).partial().shape,
    people: z.array(personSchema).max(50).optional(),
    schedule: z.array(scheduleItemSchema).max(100).optional(),
  })
  .superRefine((d, ctx) => {
    addCrossFieldIssues(d, ctx);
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

export const cancelEventSchema = z.object({ eventId: z.uuid() });

export type CancelEventInput = z.input<typeof cancelEventSchema>;

/* ------------------------------------------------------------------ */
/*  Shared ActionResult type                                          */
/* ------------------------------------------------------------------ */

export type ActionResult<T = void> =
  | (T extends void ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string; field?: string };
