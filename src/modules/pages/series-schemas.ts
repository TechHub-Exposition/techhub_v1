import { z } from "zod";
import { postgresId } from "@/lib/postgres-id";
import { isSafeHttpsUrl } from "@/lib/safe-url";

// Same shape as private.is_storage_path, limited to the event-covers bucket (FR-SER-3: "same upload
// rules as event covers").
const COVER_PATH_RE =
  /^event-covers\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));

const httpsUrlOrEmpty = z
  .string()
  .trim()
  .max(500)
  .optional()
  .or(z.literal(""))
  .refine((v) => !v || isSafeHttpsUrl(v), "must be a full https:// link");

export const SERIES_MAX_STATS = 4;

/**
 * FR-SER-3: fields a page member may set on a past-edition entry. Never `status`, `created_by`,
 * `reviewed_at` (P0 rule 6); the database forces those and re-checks every limit here.
 */
export const saveSeriesEditionSchema = z.object({
  /** Present when editing an existing entry. */
  id: z.uuid().optional(),
  pageId: z.uuid(),
  year: z.coerce.number().int().min(1990).max(2100),
  title: z.string().trim().min(1).max(80),
  heldOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal("")),
  coverPath: z.string().regex(COVER_PATH_RE).optional().or(z.literal("")),
  story: optionalText(1500),
  stats: z
    .array(z.object({ label: z.string().trim().min(1).max(20), value: z.string().trim().min(1).max(12) }))
    .max(SERIES_MAX_STATS),
  highlight: optionalText(120),
  photoAlbumUrl: httpsUrlOrEmpty,
  recapUrl: httpsUrlOrEmpty,
  eventId: postgresId.optional().or(z.literal("")),
});
export type SaveSeriesEditionInput = z.input<typeof saveSeriesEditionSchema>;

export const deleteSeriesEditionSchema = z.object({ id: z.uuid() });

export type SeriesActionResult =
  | { ok: true; status: "pending" | "approved" | "rejected" | null }
  | { ok: false; error: string; field?: string };
