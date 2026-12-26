import { z } from "zod";

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const lookupSlug = z.string().max(40).regex(slugPattern);

export const feedCursorSchema = z.object({
  /** public.engagement_score() of the last event shown (FR-DISC-12). */
  score: z.number().int().nonnegative(),
  startsAt: z.iso.datetime({ offset: true }).max(40),
  slug: z.string().max(140).regex(slugPattern),
});

const filtersSchema = z.object({
  date: z.enum(["this-week", "this-weekend"]).optional(),
  price: z.literal("free").optional(),
  city: lookupSlug.optional(),
  mode: z.literal("online").optional(),
  type: lookupSlug.optional(),
  subtype: lookupSlug.optional(),
  following: z.literal("1").optional(),
  /** FR-PRO-7: only events with one of the signed-in user's interest topics. */
  foryou: z.literal("1").optional(),
});

export type FeedCursor = z.infer<typeof feedCursorSchema>;
export type FeedFilters = z.infer<typeof filtersSchema>;

export function parseFeedParams(input: Record<string, string | string[] | undefined> | URLSearchParams) {
  const params = input instanceof URLSearchParams
    ? Object.fromEntries([...Object.keys(filtersSchema.shape), "score", "after", "afterSlug"].map((key) => {
        const values = input.getAll(key);
        return [key, values.length > 1 ? values : values[0]];
      }))
    : input;
  const filters = filtersSchema.safeParse(params);
  if (!filters.success || (filters.data.subtype && !filters.data.type)) return null;
  if (params.score === undefined && params.after === undefined && params.afterSlug === undefined) return { filters: filters.data };

  const cursor = feedCursorSchema.safeParse({
    score: typeof params.score === "string" && /^\d{1,15}$/.test(params.score) ? Number(params.score) : undefined,
    startsAt: params.after,
    slug: params.afterSlug,
  });
  return cursor.success ? { filters: filters.data, cursor: cursor.data } : null;
}

export function feedHref(filters: FeedFilters, cursor?: FeedCursor): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  if (cursor) {
    params.set("score", String(cursor.score));
    params.set("after", cursor.startsAt);
    params.set("afterSlug", cursor.slug);
  }
  return params.size ? `/feed?${params}` : "/";
}

/** Exclusive end of the Monday-to-Sunday week in Sri Lanka. */
export function sriLankaWeekEnd(now: Date): string {
  const offset = 330 * 60_000;
  const local = new Date(now.getTime() + offset);
  const daysUntilMonday = 7 - ((local.getUTCDay() + 6) % 7);
  const monday = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + daysUntilMonday);
  return new Date(monday - offset).toISOString();
}

export function sriLankaWeekend(now: Date) {
  const end = sriLankaWeekEnd(now);
  return { start: new Date(Date.parse(end) - 2 * 86_400_000).toISOString(), end };
}
