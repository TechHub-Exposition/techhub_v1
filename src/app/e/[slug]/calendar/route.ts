import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { createEventCalendar, eventPath, getEventRouteStatus, getPublicCalendarEvent } from "@/modules/events";

export async function GET(_request: Request, { params }: RouteContext<"/e/[slug]/calendar">) {
  const { slug } = await params;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 140) {
    return new Response(null, { status: 404 });
  }
  const event = await getPublicCalendarEvent(slug);
  if (!event) {
    const status = await getEventRouteStatus(slug);
    return new Response(null, { status: status === "gone" ? 410 : 404 });
  }

  const url = `${publicEnv().NEXT_PUBLIC_SITE_URL}${eventPath(event.slug)}`;
  const location = event.mode === "online"
    ? messages.home.online
    : [event.venueName, event.city].filter(Boolean).join(", ");
  return new Response(createEventCalendar({ ...event, url, location }), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${event.slug}.ics"`,
      "X-Robots-Tag": "noindex",
    },
  });
}
