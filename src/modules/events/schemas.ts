import { z } from "zod";
import { crossFieldIssues, eventFields } from "./field-rules";

const uuidOrNull = z.uuid().nullable().optional();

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
  .object({ ...eventInputShape, turnstileToken: z.string().min(1) })
  .superRefine((d, ctx) =>
    // On a new event an omitted field is empty, so every cross-field rule applies.
    addCrossFieldIssues(
      {
        ...d,
        venue_name: d.venue_name ?? null,
        city: d.city ?? null,
        registration_url: d.registration_url ?? null,
      },
      ctx,
    ),
  );

export type SubmitEventInput = z.input<typeof submitEventSchema>;

/* ------------------------------------------------------------------ */
/*  Edit event schema (FR-SUB-8, FR-VER-3)                            */
/* ------------------------------------------------------------------ */

/**
 * Every field optional. Cross-field rules run only on the fields sent together; the DB checks the
 * merged row.
 */
export const editEventSchema = z
  .object({ eventId: z.uuid(), ...z.object(eventInputShape).partial().shape })
  .superRefine(addCrossFieldIssues);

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
