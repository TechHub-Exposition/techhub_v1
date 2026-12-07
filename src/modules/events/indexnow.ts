import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { buildIndexNowRequest, isIndexNowEnabled } from "@/lib/indexnow";
import { createPublicClient } from "@/lib/supabase/public";
import { landingPathsForEvent } from "./landing";

type FacetRow = {
  type: string;
  subtype: string | null;
  city: string | null;
  topics: string[];
  mode: "in_person" | "online" | "hybrid";
  starts_at: string;
  institution: { slug: string } | null;
};

/**
 * Landing pages an event appears in, read through RLS like any visitor. Events that are no longer
 * public (unpublished, pending) are not visible here, so their landing pages are picked up by the
 * hourly refresh and the sitemap `lastmod` instead.
 */
async function landingPathsFor(slugs: string[]): Promise<string[]> {
  if (slugs.length === 0) return [];
  const { data, error } = await createPublicClient()
    .from("events")
    .select("type, subtype, city, topics, mode, starts_at, institution:institutions(slug)")
    .in("slug", slugs)
    .eq("status", "approved");
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as FacetRow[]).flatMap((e) =>
    landingPathsForEvent({
      type: e.type,
      subtype: e.subtype,
      city: e.city,
      topics: e.topics ?? [],
      institutionSlug: e.institution?.slug ?? null,
      mode: e.mode,
      startsAt: e.starts_at,
    }),
  );
}

/**
 * FR-SEO-14: pings IndexNow with the changed event, host page and affected landing URLs. Never
 * throws and never blocks the caller: a failed ping must not fail a publish. Runs in `waitUntil` on
 * Workers so the work outlives the response; falls back to a detached promise elsewhere.
 */
export function pingIndexNow(paths: Iterable<string>, eventSlugs: Iterable<string> = []): void {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const key = process.env.INDEXNOW_KEY;
  if (!isIndexNowEnabled(siteUrl, key)) return;

  const changed = [...paths];
  const slugs = [...eventSlugs];

  const task = (async () => {
    const landing = await landingPathsFor(slugs).catch((err: unknown) => {
      console.error("[indexnow] could not resolve landing pages", err);
      return [] as string[];
    });
    const req = buildIndexNowRequest(siteUrl, key, [...changed, ...landing]);
    if (!req) return;
    const sent = (JSON.parse(req.init.body) as { urlList: string[] }).urlList;
    const res = await fetch(req.url, req.init);
    console.info(`[indexnow] submitted ${sent.length} url(s), status ${res.status}: ${sent.join(" ")}`);
  })().catch((err: unknown) => {
    console.error("[indexnow] ping failed", err);
  });

  try {
    getCloudflareContext().ctx.waitUntil(task);
  } catch {
    // Not on Workers (tests, plain `next dev`): the detached promise above is enough.
  }
}
