/**
 * CSV import for seed/admin-entered events (FR-SEED-2). Pure parsing and validation only — no
 * file or network I/O — so it is unit-testable and reusable by the future admin create form
 * (D), which should validate against this same schema rather than re-deriving the rules.
 *
 * Mirrors the DB's own checks (supabase/migrations/20261201050000_events.sql) so a bad row is
 * rejected here, with its row number, before it ever reaches Postgres. The DB triggers remain
 * the authority (SEC-1: Postgres is the security boundary) — this is a friendlier first pass.
 */
import { z } from "zod";
import { HTTPS_URL_RE, SLUG_RE, httpsUrl, isoDateTime } from "./field-rules";

export const EVENT_CSV_COLUMNS = [
  "type",
  "subtype",
  "topics",
  "title",
  "summary",
  "description_md",
  "starts_at",
  "ends_at",
  "mode",
  "venue_name",
  "address",
  "city",
  "online_url",
  "registration_mode",
  "registration_url",
  "price_lkr",
  "capacity",
  "tags",
  "host_institution",
] as const;

export type EventCsvColumn = (typeof EVENT_CSV_COLUMNS)[number];

/** Raw string fields as read from one CSV row, keyed by header name. */
export type RawCsvRow = Record<string, string>;

/** Live reference data the importer must look up once and pass in, so rows resolve by slug. */
export type SeedImportLookups = {
  typeSlugs: ReadonlySet<string>;
  /** `"<type>:<subtype>"` pairs. */
  subtypeKeys: ReadonlySet<string>;
  topicSlugs: ReadonlySet<string>;
  citySlugs: ReadonlySet<string>;
  institutionSlugs: ReadonlySet<string>;
};

const listField = (sep = "|") =>
  z
    .string()
    .transform((v) => v.split(sep).map((s) => s.trim()).filter((s) => s.length > 0));

/** One already-split, still-unvalidated CSV row (strings only, as a spreadsheet gives them). */
const baseRowSchema = z.object({
  type: z.string().trim().regex(SLUG_RE, "unknown type slug"),
  subtype: z.string().trim().optional().or(z.literal("")),
  topics: listField(),
  title: z.string().trim().min(5, "must be 5-120 characters").max(120, "must be 5-120 characters"),
  summary: z.string().trim().min(20, "must be 20-300 characters").max(300, "must be 20-300 characters"),
  description_md: z.string().max(10000).optional().or(z.literal("")),
  starts_at: isoDateTime(),
  ends_at: isoDateTime(),
  mode: z.enum(["in_person", "online", "hybrid"]),
  venue_name: z.string().trim().min(1).max(120).optional().or(z.literal("")),
  address: z.string().max(300).optional().or(z.literal("")),
  city: z.string().trim().regex(SLUG_RE).optional().or(z.literal("")),
  online_url: httpsUrl().optional().or(z.literal("")),
  registration_mode: z.enum(["url", "none"]),
  registration_url: z.string().optional().or(z.literal("")),
  price_lkr: z.string().optional().or(z.literal("")),
  capacity: z.string().optional().or(z.literal("")),
  tags: listField(),
  host_institution: z.string().trim().optional().or(z.literal("")),
  // Optional column: not in EVENT_CSV_COLUMNS, so CSVs written before it existed still import.
  photo_album_url: httpsUrl().optional().or(z.literal("")),
  // Optional column, same reason: the event's own website (events.social_links.website).
  website_url: httpsUrl(300).optional().or(z.literal("")),
  // Optional host page (FR-ORG: events belong to a page). `host_page` is the page handle; the CLI
  // links an existing approved page or, given `host_page_name`, creates one owned by the importer.
  host_page: z
    .string()
    .trim()
    .regex(/^[a-z0-9_]{3,30}$/, "must be a page handle: 3-30 of a-z, 0-9, _")
    .optional()
    .or(z.literal("")),
  host_page_name: z
    .string()
    .trim()
    .min(2, "must be 2-80 characters")
    .max(80, "must be 2-80 characters")
    .optional()
    .or(z.literal("")),
});

export type ValidatedEventRow = {
  type: string;
  subtype: string | null;
  topics: string[];
  title: string;
  summary: string;
  descriptionMd: string | null;
  startsAt: string;
  endsAt: string;
  mode: "in_person" | "online" | "hybrid";
  venueName: string | null;
  address: string | null;
  city: string | null;
  onlineUrl: string | null;
  registrationMode: "url" | "none";
  registrationUrl: string | null;
  priceLkr: number | null;
  capacity: number | null;
  tags: string[];
  hostInstitutionSlug: string | null;
  photoAlbumUrl: string | null;
  websiteUrl: string | null;
  hostPageHandle: string | null;
  hostPageName: string | null;
};

/** One field error, so the CLI can report "row N: field: message". */
export class RowValidationError extends Error {
  constructor(public readonly field: string, detail: string) {
    super(`${field}: ${detail}`);
    this.name = "RowValidationError";
  }
}

function emptyToNull(v: string | undefined): string | null {
  return v === undefined || v === "" ? null : v;
}

/**
 * Validates one raw CSV row against the same rules the DB enforces, resolving slugs against
 * `lookups`. Throws `RowValidationError` on the first problem found (fail fast, per row).
 */
export function validateEventRow(raw: RawCsvRow, lookups: SeedImportLookups): ValidatedEventRow {
  const parsed = baseRowSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new RowValidationError(String(issue.path[0] ?? "row"), issue.message);
  }
  const row = parsed.data;

  if (!lookups.typeSlugs.has(row.type)) {
    throw new RowValidationError("type", `unknown event type "${row.type}"`);
  }
  const subtype = emptyToNull(row.subtype);
  if (subtype !== null && !lookups.subtypeKeys.has(`${row.type}:${subtype}`)) {
    throw new RowValidationError("subtype", `"${subtype}" is not a subtype of "${row.type}"`);
  }

  if (row.topics.length < 1 || row.topics.length > 3) {
    throw new RowValidationError("topics", "must list 1 to 3 topics");
  }
  if (new Set(row.topics).size !== row.topics.length) {
    throw new RowValidationError("topics", "topics must not repeat");
  }
  for (const topic of row.topics) {
    if (!lookups.topicSlugs.has(topic)) {
      throw new RowValidationError("topics", `unknown topic "${topic}"`);
    }
  }

  if (new Date(row.ends_at).getTime() <= new Date(row.starts_at).getTime()) {
    throw new RowValidationError("ends_at", "must be after starts_at");
  }

  const city = emptyToNull(row.city);
  const venueName = emptyToNull(row.venue_name);
  if (row.mode !== "online" && (city === null || venueName === null)) {
    throw new RowValidationError("venue_name", "venue_name and city are required unless mode is online");
  }
  if (city !== null && !lookups.citySlugs.has(city)) {
    throw new RowValidationError("city", `unknown city "${city}"`);
  }
  if (row.mode === "online" && emptyToNull(row.online_url) === null) {
    throw new RowValidationError("online_url", "required when mode is online");
  }

  const registrationUrlRaw = emptyToNull(row.registration_url);
  if (row.registration_mode === "url") {
    if (registrationUrlRaw === null) {
      throw new RowValidationError("registration_url", "required when registration_mode is url");
    }
    if (!HTTPS_URL_RE.test(registrationUrlRaw) || registrationUrlRaw.length > 500) {
      throw new RowValidationError("registration_url", "must be a valid https:// URL");
    }
  } else if (registrationUrlRaw !== null) {
    throw new RowValidationError("registration_url", "must be empty when registration_mode is none");
  }

  const priceLkrRaw = emptyToNull(row.price_lkr);
  let priceLkr: number | null = null;
  if (priceLkrRaw !== null) {
    priceLkr = Number(priceLkrRaw);
    if (!Number.isInteger(priceLkr) || priceLkr < 0) {
      throw new RowValidationError("price_lkr", "must be a non-negative integer");
    }
  }

  const capacityRaw = emptyToNull(row.capacity);
  let capacity: number | null = null;
  if (capacityRaw !== null) {
    capacity = Number(capacityRaw);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100000) {
      throw new RowValidationError("capacity", "must be an integer between 1 and 100000");
    }
  }

  if (row.tags.length > 5) {
    throw new RowValidationError("tags", "at most 5 tags");
  }
  for (const tag of row.tags) {
    if (tag.length < 2 || tag.length > 24) {
      throw new RowValidationError("tags", `tag "${tag}" must be 2-24 characters`);
    }
  }

  const hostInstitutionSlug = emptyToNull(row.host_institution);
  if (hostInstitutionSlug !== null && !lookups.institutionSlugs.has(hostInstitutionSlug)) {
    throw new RowValidationError("host_institution", `unknown institution "${hostInstitutionSlug}"`);
  }

  const hostPageHandle = emptyToNull(row.host_page);
  const hostPageName = emptyToNull(row.host_page_name);
  if (hostPageName !== null && hostPageHandle === null) {
    throw new RowValidationError("host_page_name", "needs host_page (the page handle) as well");
  }

  return {
    type: row.type,
    subtype,
    topics: row.topics,
    title: row.title,
    summary: row.summary,
    descriptionMd: emptyToNull(row.description_md),
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    mode: row.mode,
    venueName,
    address: emptyToNull(row.address),
    city,
    onlineUrl: emptyToNull(row.online_url),
    registrationMode: row.registration_mode,
    registrationUrl: registrationUrlRaw,
    priceLkr,
    capacity,
    tags: row.tags.map((t) => t.toLowerCase()),
    hostInstitutionSlug,
    photoAlbumUrl: emptyToNull(row.photo_album_url),
    websiteUrl: emptyToNull(row.website_url),
    hostPageHandle,
    hostPageName,
  };
}

/**
 * Minimal RFC 4180 CSV parser: quoted fields, doubled `""` escapes, `\r\n` or `\n` line endings.
 * Returns rows of raw string cells; the caller matches them to headers.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const src = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += c;
      i += 1;
      continue;
    }
    if (c === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (c === ",") {
      row.push(field);
      field = "";
      i += 1;
      continue;
    }
    if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i += 1;
      continue;
    }
    field += c;
    i += 1;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}

/** Parses a CSV document into header-keyed raw rows, validating the header line itself. */
export function parseEventCsv(text: string): RawCsvRow[] {
  const rows = parseCsv(text);
  if (rows.length === 0) {
    return [];
  }
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const missing = EVENT_CSV_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length > 0) {
    throw new RowValidationError("header", `missing column(s): ${missing.join(", ")}`);
  }
  // A spreadsheet saved as CSV ends with comma-only lines for its unused formula rows: drop those.
  // A blank row between events is rejected instead, so row numbers in later errors stay exact.
  const isBlank = (cells: string[]) => cells.every((c) => c.trim() === "");
  const body = rows.slice(1);
  while (body.length > 0 && isBlank(body[body.length - 1])) body.pop();
  const gap = body.findIndex(isBlank);
  if (gap !== -1) {
    throw new RowValidationError(`row ${gap + 2}`, "blank row between events; delete it");
  }
  return body.map((cells) => {
    const record: RawCsvRow = {};
    header.forEach((name, idx) => {
      record[name] = cells[idx] ?? "";
    });
    return record;
  });
}
