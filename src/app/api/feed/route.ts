import { feedHref, getUpcomingFeed, parseFeedParams } from "@/modules/events";

export async function GET(request: Request) {
  const feed = parseFeedParams(new URL(request.url).searchParams);
  if (!feed?.cursor) return new Response(null, { status: 400 });

  const page = await getUpcomingFeed(feed.filters, feed.cursor);
  return Response.json({
    events: page.events,
    nextHref: page.nextCursor ? feedHref(feed.filters, page.nextCursor) : null,
  }, { headers: { "X-Robots-Tag": "noindex", "Cache-Control": "no-store" } });
}
