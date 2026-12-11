import { getOgLanding, renderLandingImage } from "@/modules/events";

// FR-SEO-3: one templated image per event type and subtype, and a generic one for the site.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const landing = await getOgLanding(params.get("type"), params.get("subtype"));
  if (!landing) return new Response(null, { status: 404 });
  return renderLandingImage(landing);
}
