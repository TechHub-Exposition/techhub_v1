import { z } from "zod";

const searchSchema = z.object({
  q: z.string().trim().max(200).default(""),
  past: z.literal("1").optional(),
  host: z.uuid().optional(),
  after: z.iso.datetime({ offset: true }).max(40).optional(),
  afterId: z.uuid().optional(),
}).refine(({ after, afterId }) => Boolean(after) === Boolean(afterId));

export type EventSearch = z.output<typeof searchSchema>;

export function parseEventSearch(input: Record<string, string | string[] | undefined>) {
  return searchSchema.safeParse(input);
}

export function eventSearchHref({ q, past, host, after, afterId }: EventSearch): string {
  const params = new URLSearchParams({ q });
  if (past) params.set("past", past);
  if (host) params.set("host", host);
  if (after && afterId) {
    params.set("after", after);
    params.set("afterId", afterId);
  }
  return `/search?${params}`;
}
