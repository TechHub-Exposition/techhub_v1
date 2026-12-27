import { isSafeHttpsUrl } from "./safe-url";

export type JsonLdPerson = { name: string; url?: string | null };
export type JsonLdOrg = { name: string; url?: string | null };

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
  /** Online or registration join link for online and hybrid events. */
  onlineUrl?: string | null;
  priceLkr: number | null;
  capacity?: number | null;
  cancelledAt: string | null;
  /** Set by the DB when an approved event's start moves (FR-SEO-11). */
  previousStartsAt?: string | null;
  /** Mode before the event moved online (set by the database), for EventMovedOnline. */
  previousMode?: string | null;
  /** First approval time: when tickets "became available" (`offers.validFrom`). */
  approvedAt?: string | null;
  registrationUrl: string | null;
  /** The event's own website and social media. Non-https links are dropped. */
  sameAs?: (string | null | undefined)[];
  /** Absolute public URL of the cover image. */
  imageUrl?: string | null;
  hostName: string | null;
  /** Public URL of the host's page (`/p/<handle>`); null when the host is a person. */
  hostPageUrl?: string | null;
  /** Speakers, instructors and panelists (FR-SEO-4 `performer`). */
  performers?: JsonLdPerson[];
  /** Sponsors (FR-SEO-4 `sponsor`). */
  sponsors?: JsonLdOrg[];
  /** FR-SER-2: the event series this event is an edition of (`superEvent`). */
  series?: { name: string; url: string } | null;
  siteUrl: string;
};

export type BreadcrumbItem = {
  name: string;
  url?: string;
};

export type OrganizationJsonLdInput = {
  name: string;
  url: string;
  logoUrl?: string | null;
  /** External profile links (website, LinkedIn, ...). Non-https links are dropped. */
  sameAs?: (string | null | undefined)[];
};

const SLT_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * FR-SEO-4: Google wants an offset on every date. Sri Lanka has no DST, so SLT is a fixed
 * +05:30: `2026-12-10T04:00:00Z` becomes `2026-12-10T09:30:00+05:30`.
 */
export function toSltIso(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${new Date(date.getTime() + SLT_OFFSET_MS).toISOString().slice(0, 19)}+05:30`;
}

const compact = <T extends Record<string, unknown>>(obj: T): T =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== null)) as T;

const safeUrl = (url: string | null | undefined): string | undefined =>
  isSafeHttpsUrl(url) ? url : undefined;

/**
 * FR-EVT-6 / FR-SEO-4 / SEC-8: Builds Schema.org Event JSON-LD. Dates carry +05:30, the status
 * reflects cancellation and rescheduling (FR-SEO-11), and every value from the database is treated
 * as untrusted: only https URLs are emitted, and `serializeJsonLd` escapes `<` so nothing can
 * break out of the `<script>` block.
 */
export function buildEventJsonLd(event: EventJsonLdInput): Record<string, unknown> {
  const eventUrl = `${event.siteUrl}/e/${event.slug}`;

  const attendanceMode =
    event.mode === "online"
      ? "https://schema.org/OnlineEventAttendanceMode"
      : event.mode === "hybrid"
        ? "https://schema.org/MixedEventAttendanceMode"
        : "https://schema.org/OfflineEventAttendanceMode";

  // FR-SEO-11: cancelled wins, then moved online, then rescheduled; a moved start date reports the old one.
  const movedOnline = !event.cancelledAt && event.mode === "online" && Boolean(event.previousMode);
  const rescheduled = !event.cancelledAt && Boolean(event.previousStartsAt);
  const eventStatus = event.cancelledAt
    ? "https://schema.org/EventCancelled"
    : movedOnline
      ? "https://schema.org/EventMovedOnline"
      : rescheduled
        ? "https://schema.org/EventRescheduled"
        : "https://schema.org/EventScheduled";

  const place = {
    "@type": "Place",
    name: event.venueName ?? event.city ?? "Sri Lanka",
    address: compact({
      "@type": "PostalAddress",
      streetAddress: event.address ?? undefined,
      addressLocality: event.city ?? undefined,
      addressCountry: "LK",
    }),
  };
  const virtual = {
    "@type": "VirtualLocation",
    url: safeUrl(event.onlineUrl) ?? safeUrl(event.registrationUrl) ?? eventUrl,
  };
  const location =
    event.mode === "online" ? virtual : event.mode === "hybrid" ? [place, virtual] : place;

  const organizer = event.hostName
    ? compact({
        "@type": event.hostPageUrl ? "Organization" : "Person",
        name: event.hostName,
        url: event.hostPageUrl ?? undefined,
      })
    : undefined;

  const performers = (event.performers ?? []).map((p) =>
    compact({ "@type": "Person", name: p.name, url: safeUrl(p.url) }),
  );
  const sponsors = (event.sponsors ?? []).map((s) =>
    compact({ "@type": "Organization", name: s.name, url: safeUrl(s.url) }),
  );

  const sameAs = (event.sameAs ?? []).filter((u): u is string => isSafeHttpsUrl(u));

  return compact({
    "@context": "https://schema.org",
    "@type": event.schemaOrgType || "Event",
    name: event.title,
    description: event.summary,
    startDate: toSltIso(event.startsAt),
    endDate: toSltIso(event.endsAt),
    previousStartDate:
      rescheduled && event.previousStartsAt ? toSltIso(event.previousStartsAt) : undefined,
    eventAttendanceMode: attendanceMode,
    eventStatus,
    url: eventUrl,
    sameAs: sameAs.length > 0 ? sameAs : undefined,
    location,
    image: event.imageUrl ? [event.imageUrl] : undefined,
    organizer,
    performer: performers.length > 0 ? performers : undefined,
    sponsor: sponsors.length > 0 ? sponsors : undefined,
    superEvent: event.series ? { "@type": "EventSeries", name: event.series.name, url: event.series.url } : undefined,
    maximumAttendeeCapacity: event.capacity ?? undefined,
    // Price 0 means free. A null price is shown as "Free" in the UI, so it is 0 here too.
    offers: compact({
      "@type": "Offer",
      price: event.priceLkr ?? 0,
      priceCurrency: "LKR",
      url: safeUrl(event.registrationUrl) ?? eventUrl,
      availability: "https://schema.org/InStock",
      validFrom: event.approvedAt ? toSltIso(event.approvedAt) : undefined,
    }),
  });
}

/**
 * FR-SEO-12: BreadcrumbList JSON-LD for Home › Type › Subtype › Event (or Home › Events in {City}).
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

/** FR-SEO-17: Organization markup for `/p/[handle]` (clubs, companies, communities). */
export function buildOrganizationJsonLd(org: OrganizationJsonLdInput): Record<string, unknown> {
  const sameAs = (org.sameAs ?? []).filter((u): u is string => isSafeHttpsUrl(u));
  return compact({
    "@context": "https://schema.org",
    "@type": "Organization",
    name: org.name,
    url: org.url,
    logo: safeUrl(org.logoUrl),
    sameAs: sameAs.length > 0 ? sameAs : undefined,
  });
}

export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
