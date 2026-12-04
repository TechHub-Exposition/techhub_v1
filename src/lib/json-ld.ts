import { isSafeHttpsUrl } from "./safe-url";

export type EventJsonLdInput = {
  slug: string;
  title: string;
  summary: string;
  startsAt: string;
  endsAt: string;
  mode: "in_person" | "online" | "hybrid";
  venueName: string | null;
  address: string | null;
  city: string | null;
  priceLkr: number | null;
  cancelledAt: string | null;
  registrationUrl: string | null;
  hostName: string | null;
  siteUrl: string;
};

/**
 * FR-EVT-6 / SEC-8: Builds Schema.org Event JSON-LD with EventCancelled when cancelled,
 * and escapes `<` as `\u003c` so embedded script tags cannot break out of `<script>`.
 */
export function buildEventJsonLd(event: EventJsonLdInput): Record<string, unknown> {
  const attendanceMode =
    event.mode === "online"
      ? "https://schema.org/OnlineEventAttendanceMode"
      : event.mode === "hybrid"
        ? "https://schema.org/MixedEventAttendanceMode"
        : "https://schema.org/OfflineEventAttendanceMode";

  const eventStatus = event.cancelledAt
    ? "https://schema.org/EventCancelled"
    : "https://schema.org/EventScheduled";

  const location =
    event.mode === "online"
      ? { "@type": "VirtualLocation", url: `${event.siteUrl}/e/${event.slug}` }
      : {
          "@type": "Place",
          name: event.venueName ?? event.city ?? "Sri Lanka",
          address: {
            "@type": "PostalAddress",
            streetAddress: event.address ?? undefined,
            addressLocality: event.city ?? undefined,
            addressCountry: "LK",
          },
        };

  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    description: event.summary,
    startDate: event.startsAt,
    endDate: event.endsAt,
    eventAttendanceMode: attendanceMode,
    eventStatus,
    url: `${event.siteUrl}/e/${event.slug}`,
    location,
    organizer: event.hostName
      ? { "@type": "Organization", name: event.hostName }
      : undefined,
    offers:
      event.priceLkr !== null
        ? {
            "@type": "Offer",
            price: event.priceLkr,
            priceCurrency: "LKR",
            url: isSafeHttpsUrl(event.registrationUrl)
              ? event.registrationUrl
              : `${event.siteUrl}/e/${event.slug}`,
          }
        : undefined,
  };
}

export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
