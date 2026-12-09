import {
  buildSitemapIndex,
  buildUrlset,
  eventSitemapFiles,
  landingEventsOf,
  landingSitemapEntries,
  landingSitemapFiles,
  listLandingIntroWords,
  listSitemapEvents,
  PAGES_SITEMAP_NAME,
  pageSitemapEntries,
  sitemapIndexEntries,
} from "@/modules/events";
import { listPageSitemapRows } from "@/modules/pages";

// FR-SEO-5. Rendered on the first request, then cached; on-demand revalidation refreshes it when
// events change. Daily otherwise: about a dozen files share the 1,000 KV writes/day budget
// (docs/decisions/0002). generateStaticParams makes the dynamic segment ISR; without it the route
// stays dynamic and `revalidate` is ignored.
export const revalidate = 86400;
export function generateStaticParams() {
  return [];
}

const XML = { "Content-Type": "application/xml; charset=utf-8" };
const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*\.xml$/;

/**
 * `/sitemap.xml` is rewritten here as `index.xml` (next.config.ts); everything else is a child file.
 * A Worker request may make 50 subrequests, so each file loads only what it needs: pages.xml reads
 * pages, event files read events, landing*.xml reads events and the intro copy, and the index
 * reads events and copy but lists pages.xml without querying it.
 */
export async function GET(_request: Request, { params }: RouteContext<"/sitemaps/[name]">) {
  const { name } = await params;
  if (name.length > 80 || !NAME_RE.test(name)) return new Response(null, { status: 404 });

  if (name === PAGES_SITEMAP_NAME) {
    return new Response(buildUrlset(pageSitemapEntries(await listPageSitemapRows())), { headers: XML });
  }

  const records = await listSitemapEvents();
  const files = eventSitemapFiles(records);
  if (name === "index.xml" || name.startsWith("landing")) {
    const entries = landingSitemapEntries(landingEventsOf(records), await listLandingIntroWords());
    files.push(...landingSitemapFiles(entries));
  }

  if (name === "index.xml") {
    const children = [...sitemapIndexEntries(files), { path: `/sitemaps/${PAGES_SITEMAP_NAME}` }];
    return new Response(buildSitemapIndex(children), { headers: XML });
  }
  const file = files.find((f) => f.name === name);
  // Unknown names are a real 404, never an empty 200.
  if (!file) return new Response(null, { status: 404 });
  return new Response(buildUrlset(file.entries), { headers: XML });
}
