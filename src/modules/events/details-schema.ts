/**
 * Per-type and per-subtype Zod schemas for `events.details` (FR-TYPE-8, FR-TYPE-16).
 * Keep in sync with `event_types.details_schema` and `event_subtypes.details_schema` in
 * `supabase/migrations/20261201025000_seed_lookups.sql` (verified by schemas.test.ts) and
 * the 4 KB / no-links-in-text trigger in `20261201050000_events.sql`.
 */
import { z } from "zod";
import { httpsUrl, isoDateTime } from "./field-rules";

export const DETAILS_MAX_BYTES = 4096;

const noLinkText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `must be ${max} characters or fewer`)
    .refine((v) => !/(?:https?:\/\/|javascript:)/i.test(v), "links are not allowed in text fields");

const workshopDetailsShape = {
  prerequisites: noLinkText(300).optional(),
  what_to_bring: noLinkText(300).optional(),
  level: z.enum(["beginner", "intermediate", "advanced", "all"]).optional(),
};

const hackathonBaseShape = {
  team_size_min: z.number().int().min(1).max(50).optional(),
  team_size_max: z.number().int().min(1).max(50).optional(),
  eligibility: noLinkText(300).optional(),
  submission_deadline: isoDateTime().optional(),
};

const hackathonSubtypeShapes: Record<string, z.ZodRawShape> = {
  startup: {
    stage: z.enum(["idea", "mvp"]).optional(),
    investor_judging: z.boolean().optional(),
  },
  ctf: {
    ctf_format: z.enum(["jeopardy", "attack_defense", "mixed"]).optional(),
    platform_url: httpsUrl(500).optional(),
  },
  datathon: {
    dataset_provided: z.boolean().optional(),
  },
  makeathon: {
    hardware: z.enum(["provided", "bring_your_own", "mixed"]).optional(),
    rules_url: httpsUrl(500).optional(),
  },
  robotics: {
    hardware: z.enum(["provided", "bring_your_own", "mixed"]).optional(),
    rules_url: httpsUrl(500).optional(),
  },
};

const careerFairDetailsShape = {
  audience: noLinkText(200).optional(),
  cv_required: z.boolean().optional(),
};

const webinarDetailsShape = {
  platform: noLinkText(60).optional(),
};

export function detailsSchemaFor(type: string, subtype?: string | null) {
  let shape: z.ZodRawShape = {};
  if (type === "workshops") {
    shape = workshopDetailsShape;
  } else if (type === "hackathons") {
    shape = {
      ...hackathonBaseShape,
      ...(subtype && hackathonSubtypeShapes[subtype] ? hackathonSubtypeShapes[subtype] : {}),
    };
  } else if (type === "career-fairs") {
    shape = careerFairDetailsShape;
  } else if (type === "webinars") {
    shape = webinarDetailsShape;
  }
  return z
    .object(shape)
    .strict()
    .refine(
      (obj) => new TextEncoder().encode(JSON.stringify(obj)).length <= DETAILS_MAX_BYTES,
      "details must be 4 KB or smaller",
    );
}

/** Strip empty strings / undefined values from UI details before validation and persistence. */
export function cleanDetails(raw: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!raw) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v === undefined || v === null || v === "") continue;
    out[k] = v;
  }
  return out;
}

export function validateEventDetails(
  type: string,
  subtype: string | null | undefined,
  details: Record<string, unknown> | undefined,
): { ok: true; data: Record<string, unknown> } | { ok: false; message: string } {
  const cleaned = cleanDetails(details);
  const parsed = detailsSchemaFor(type, subtype).safeParse(cleaned);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "invalid details" };
  }
  return { ok: true, data: parsed.data };
}
