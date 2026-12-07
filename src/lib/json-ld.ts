import { isSafeHttpsUrl } from "./safe-url";

export type EventJsonLdInput = {
  slug: string;
  title: string;
  summary: string;
  schemaOrgType?: string | null;
  startsAt: string;
  endsAt: string;
  mode: "in_person" | "online" | "hybrid";
  venueName: string | null;
  address: string | null;
  city: string | null;
  priceLkr: number | null;
  cancelledAt: string | null;
  /** Set by the DB when an approved event's start moves (FR-SEO-11). */
  previousStartsAt?: string | null;
  registrationUrl: string | null;
  hostName: string | null;
  siteUrl: string;
};

export type BreadcrumbItem = {
  name: string;
  url?: string;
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

  // FR-SEO-11: cancelled wins over rescheduled; a moved start date reports the old one.
  const rescheduled = !event.cancelledAt && Boolean(event.previousStartsAt);
  const eventStatus = event.cancelledAt
    ? "https://schema.org/EventCancelled"
    : rescheduled
      ? "https://schema.org/EventRescheduled"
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
    "@type": event.schemaOrgType || "Event",
    name: event.title,
    description: event.summary,
    startDate: event.startsAt,
    endDate: event.endsAt,
    previousStartDate: rescheduled ? event.previousStartsAt : undefined,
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

/**
 * FR-SEO-12: BreadcrumbList JSON-LD for Home › Type › Subtype › Event.
 */
export function buildBreadcrumbJsonLd(items: BreadcrumbItem[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((entry, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: entry.name,
      ...(entry.url ? { item: entry.url } : {}),
    })),
  };
}

export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
