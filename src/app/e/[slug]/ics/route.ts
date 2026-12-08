import { canonicalUrl } from "@/lib/canonical";
import {
  createEventCalendar,
  eventPath,
  formatCalendarLocation,
  getEventRouteStatus,
  getPublicCalendarEvent,
} from "@/modules/events";

export async function GET(_request: Request, { params }: RouteContext<"/e/[slug]/ics">) {
  const { slug } = await params;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 140) {
    return new Response(null, { status: 404 });
  }
  const event = await getPublicCalendarEvent(slug);
  if (!event) {
    const status = await getEventRouteStatus(slug);
    return new Response(null, { status: status === "gone" ? 410 : 404 });
  }

  const url = canonicalUrl(eventPath(event.slug));
  const location = formatCalendarLocation(event);
  return new Response(createEventCalendar({ ...event, url, location }), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${event.slug}.ics"`,
      "X-Robots-Tag": "noindex",
    },
  });
}
