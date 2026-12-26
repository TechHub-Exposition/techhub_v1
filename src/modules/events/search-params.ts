import { z } from "zod";
import { postgresId } from "@/lib/postgres-id";
import { isValidMonth, landingKind, landingPath, monthRange, SLUG_RE } from "./landing";

export const searchDates = ["today", "weekend", "week", "month", "custom"] as const;
export const searchModes = ["in_person", "online", "hybrid"] as const;

const optional = <T extends z.ZodType>(schema: T) => schema.optional().or(z.literal("").transform(() => undefined));
const slug = optional(z.string().max(100).regex(SLUG_RE));
const day = optional(z.iso.date().refine((value) => value >= "0001-01-01" && value < "9999-12-31"));

const searchFields = z.object({
  q: z.string().trim().max(200).default(""),
  type: slug,
  subtype: slug,
  topic: slug,
  city: slug,
  institution: slug,
  mode: optional(z.enum(searchModes)),
  date: optional(z.enum(searchDates)),
  from: day,
  to: day,
  price: optional(z.literal("free")),
  /** FR-DISC-8: include events that have ended. Only widens the default "from now" window. */
  past: optional(z.literal("1")),
  after: optional(z.iso.datetime({ offset: true }).max(40)),
  afterId: optional(postgresId),
});

const searchSchema = searchFields.refine(({ type, subtype }) => !subtype || Boolean(type))
  .refine(({ after, afterId }) => Boolean(after) === Boolean(afterId))
  .refine(({ date, from, to }) => date !== "custom" || Boolean(from && to && from <= to))
  .transform((search) => search.date === "custom" ? search : { ...search, from: undefined, to: undefined });

export type EventSearch = z.output<typeof searchSchema>;

export function parseEventSearch(input: Record<string, string | string[] | undefined>) {
  return searchSchema.safeParse(input);
}

export function recoverSearchFields(input: Record<string, string | string[] | undefined>): Partial<EventSearch> {
  return Object.fromEntries(Object.entries(searchFields.shape).map(([key, field]) => [key, field.safeParse(input[key]).data]));
}

export function eventSearchHref(search: EventSearch): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) if (value) params.set(key, value);
  return params.size ? `/search?${params}` : "/search";
}

const SLT_OFFSET_MS = 330 * 60_000;
const DAY_MS = 86_400_000;

/** Bounded filters use local calendar days and an exclusive end. Week starts on Monday. */
export function searchDateRange({ date, from, to, past }: EventSearch, now: Date): { from: string; to?: string } {
  if (!date) return { from: past ? "-infinity" : now.toISOString() };

  const local = new Date(now.getTime() + SLT_OFFSET_MS);
  const today = local.toISOString().slice(0, 10);
  const weekday = local.getUTCDay();
  const daysSinceMonday = (weekday + 6) % 7;
  const move = (value: string, days: number) => new Date(Date.parse(value) + days * DAY_MS).toISOString().slice(0, 10);
  const range = (start: string, end: string) => ({ from: `${start}T00:00:00+05:30`, to: `${end}T00:00:00+05:30` });

  switch (date) {
    case "today": return range(today, move(today, 1));
    case "weekend": return range(move(today, 5 - daysSinceMonday), move(today, 7 - daysSinceMonday));
    case "week": return range(move(today, -daysSinceMonday), move(today, 7 - daysSinceMonday));
    case "month": return monthRange(today.slice(0, 7));
    case "custom": return range(from!, move(to!, 1));
  }
}

/**
 * FR-DISC-8b: the first page of a search also lists recently held matches. Not with a date filter or
 * "Include past events", whose own results already cover ended events.
 */
export function showHeldMatches({ date, past, after }: EventSearch): boolean {
  return !date && !past && !after;
}

export function searchLandingHref(search: EventSearch, now: Date): string | null {
  const { q, type, subtype, topic, city, institution, mode, date, price } = search;
  // Landing pages list recent past events too, so `past` doesn't rule a landing link out.
  if (q || price || (mode && mode !== "online")) return null;

  let month: string | undefined;
  if (date) {
    const range = searchDateRange(search, now);
    month = range.from.slice(0, 7);
    if (!isValidMonth(month, now)) return null;
    const bounds = monthRange(month);
    if (range.from !== bounds.from || range.to !== bounds.to) return null;
  }

  const filter = { type, subtype, topic, city, institution, online: mode === "online", month };
  return landingKind(filter) ? landingPath(filter) : null;
}
