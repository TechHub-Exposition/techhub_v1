import { getOgEvent, renderEventImage } from "@/modules/events";

// FR-SEO-3. 404 before any rendering for anything that is not an approved event. The page's
// og:image URL carries `?v=<updated_at>`, so a changed event gets a new cacheable URL.
export async function GET(request: Request, { params }: RouteContext<"/e/[slug]/opengraph-image">) {
  const { slug } = await params;
  const event = await getOgEvent(slug);
  if (!event) return new Response(null, { status: 404 });
  const versioned = new URL(request.url).searchParams.has("v");
  return renderEventImage(event, versioned);
}
