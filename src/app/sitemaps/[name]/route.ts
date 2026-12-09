import {
  buildSitemapIndex,
  buildUrlset,
  eventSitemapFiles,
  landingEventsOf,
  landingSitemapEntries,
  landingSitemapFiles,
  listLandingIntroWords,
  listSitemapEvents,
  sitemapIndexEntries,
} from "@/modules/events";

// FR-SEO-5. Rendered on the first request, then cached; on-demand revalidation refreshes it when
// events change. Keep >= 3600 (KV write budget, docs/decisions/0002).
export const revalidate = 3600;

const XML = { "Content-Type": "application/xml; charset=utf-8" };
const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*\.xml$/;

/** `/sitemap.xml` is rewritten here as `index.xml` (next.config.ts); everything else is a child file. */
export async function GET(_request: Request, { params }: RouteContext<"/sitemaps/[name]">) {
  const { name } = await params;
  if (name.length > 80 || !NAME_RE.test(name)) return new Response(null, { status: 404 });

  const records = await listSitemapEvents();
  const files = eventSitemapFiles(records);
  // Landing pages cost one more query, so only the index (it lists every file) and landing*.xml pay.
  if (name === "index.xml" || name.startsWith("landing")) {
    const entries = landingSitemapEntries(landingEventsOf(records), await listLandingIntroWords());
    files.push(...landingSitemapFiles(entries));
  }

  if (name === "index.xml") {
    return new Response(buildSitemapIndex(sitemapIndexEntries(files)), { headers: XML });
  }
  const file = files.find((f) => f.name === name);
  // Unknown names are a real 404, never an empty 200.
  if (!file) return new Response(null, { status: 404 });
  return new Response(buildUrlset(file.entries), { headers: XML });
}