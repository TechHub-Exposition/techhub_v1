/**
 * Shared field rules for events: one source for the submit/edit Server Actions (schemas.ts) and
 * the CSV importer (seed-import.ts), so neither drifts from the other or from the DB checks in
 * supabase/migrations/20261201050000_events.sql. The DB remains the authority (SEC-1); these
 * rules exist so users get a field error instead of a generic failure.
 */
import { z } from "zod";

export const HTTPS_URL_RE = /^https:\/\/[^\s<>"'\\]+$/;
export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** https:// only (P0 rule 8; DB `private.is_https_url`). */
export const httpsUrl = (max = 500) =>
  z
    .string()
    .trim()
    .max(max, `must be ${max} characters or fewer`)
    .refine((v) => HTTPS_URL_RE.test(v), "must be a valid https:// URL");

/** ISO 8601 with `Z` or an offset such as `+05:30` (SLT, C-4). */
export const isoDateTime = () => z.iso.datetime({ offset: true });

export const slug = () => z.string().trim().regex(SLUG_RE, "must be a slug");

/** The social networks in events.social_links, in display order. */
export const EVENT_SOCIAL_KEYS = ["linkedin", "facebook", "instagram", "x", "youtube", "github"] as const;
export type EventSocialKey = (typeof EVENT_SOCIAL_KEYS)[number];
/** Every key of events.social_links (same set as pages.links): the event's website and its networks. */
export const EVENT_LINK_KEYS = ["website", ...EVENT_SOCIAL_KEYS] as const;
export type EventLinks = Partial<Record<(typeof EVENT_LINK_KEYS)[number], string>>;

/** People type "hackx.lk": add the https:// that is missing. Anything else is left as typed. */
export function withHttps(value: string): string {
  const url = value.trim();
  return /^[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+([:/?#]\S*)?$/u.test(url) ? `https://${url}` : url;
}

const socialUrl = () => httpsUrl(300).optional().or(z.literal(""));

/** Keep only filled-in links, so a cleared field is removed rather than stored as "". */
function dropBlankLinks(links: Partial<Record<string, string | undefined>>): EventLinks {
  const out: EventLinks = {};
  for (const key of EVENT_LINK_KEYS) {
    const value = links[key]?.trim();
    if (value) out[key] = value;
  }
  return out;
}

export const eventFields = {
  type: slug(),
  subtype: slug().optional().or(z.literal("")),
  topics: z
    .array(slug())
    .min(1, "must list 1 to 3 topics")
    .max(3, "must list 1 to 3 topics")
    .refine((t) => new Set(t).size === t.length, "topics must not repeat"),
  title: z.string().trim().min(5, "must be 5-120 characters").max(120, "must be 5-120 characters"),
  summary: z
    .string()
    .trim()
    .min(20, "must be 20-300 characters")
    .max(300, "must be 20-300 characters"),
  description_md: z.string().max(10000).optional().or(z.literal("")),
  starts_at: isoDateTime(),
  ends_at: isoDateTime(),
  mode: z.enum(["in_person", "online", "hybrid"]),
  venue_name: z.string().trim().min(1).max(120).optional().or(z.literal("")),
  address: z.string().max(300).optional().or(z.literal("")),
  city: slug().optional().or(z.literal("")),
  online_url: httpsUrl().optional().or(z.literal("")),
  registration_mode: z.enum(["url", "none"]),
  registration_url: httpsUrl().optional().or(z.literal("")),
  /** Link to an external album of past editions; Techhub hosts no event photos (FR-SUB-1). */
  photo_album_url: httpsUrl().optional().or(z.literal("")),
  /** Optional website and social media links (DB CHECK: these keys, https, 300). */
  social_links: z
    .object({
      website: socialUrl(),
      linkedin: socialUrl(),
      facebook: socialUrl(),
      instagram: socialUrl(),
      x: socialUrl(),
      youtube: socialUrl(),
      github: socialUrl(),
    } satisfies Record<keyof EventLinks, unknown>)
    .strict()
    .optional()
    .transform((links) => (links === undefined ? undefined : dropBlankLinks(links))),
  price_lkr: z.number().int().nonnegative().nullable().optional(),
  capacity: z.number().int().min(1).max(100000).nullable().optional(),
  tags: z
    .array(z.string().trim().min(2, "tags must be 2-24 characters").max(24, "tags must be 2-24 characters"))
    .max(5, "at most 5 tags"),
  host_page_suggestion: z.string().trim().max(120).optional().or(z.literal("")),
} as const;

/** The subset of fields the cross-field rules read; every one may be absent on an edit. */
export type CrossFieldInput = {
  starts_at?: string;
  ends_at?: string;
  mode?: "in_person" | "online" | "hybrid";
  venue_name?: string | null;
  city?: string | null;
  online_url?: string | null;
  registration_mode?: "url" | "none";
  registration_url?: string | null;
};

export type CrossFieldIssue = { path: string; message: string };

const blank = (v: string | null | undefined) => v === undefined || v === null || v === "";

/**
 * DB table constraints that span fields (events_time_order, events_location,
 * events_registration). An online event may omit its link (FR-EVT-1). A rule is checked only when the fields it
 * needs are present, so a partial edit is judged by the DB on the merged row.
 */
export function crossFieldIssues(d: CrossFieldInput): CrossFieldIssue[] {
  const issues: CrossFieldIssue[] = [];
  if (d.starts_at && d.ends_at && Date.parse(d.ends_at) <= Date.parse(d.starts_at)) {
    issues.push({ path: "ends_at", message: "must be after starts_at" });
  }
  if (d.mode && d.mode !== "online" && "venue_name" in d && "city" in d) {
    if (blank(d.venue_name) || blank(d.city)) {
      issues.push({
        path: "venue_name",
        message: "venue_name and city are required unless mode is online",
      });
    }
  }
  if (d.registration_mode === "url" && "registration_url" in d && blank(d.registration_url)) {
    issues.push({ path: "registration_url", message: "required when registration_mode is url" });
  }
  if (d.registration_mode === "none" && !blank(d.registration_url)) {
    issues.push({ path: "registration_url", message: "must be empty when registration_mode is none" });
  }
  return issues;
}
