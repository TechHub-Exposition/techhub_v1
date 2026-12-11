import Image from "next/image";
import Link from "next/link";
import { CommentSection, ReactionButtons, ReportEventButton } from "@/modules/engagement";
import { publicEnv } from "@/lib/env";
import { formatEventDateTimeSlt } from "@/lib/format-slt";
import {
  buildBreadcrumbJsonLd,
  buildEventJsonLd,
  serializeJsonLd,
  type BreadcrumbItem,
} from "@/lib/json-ld";
import { messages } from "@/lib/messages/en";
import { SafeMarkdown } from "@/lib/safe-markdown";
import { buildMapUrl, getHostname, isSafeHttpsUrl } from "@/lib/safe-url";
import { VerifiedBadge } from "@/lib/verified-badge";
import { formatCalendarLocation, googleCalendarUrl } from "./calendar";
import { EventCalendarMenu } from "./event-calendar-menu";
import { EventShareMenu } from "./event-card-share";
import { eventCardImage } from "./format";
import { eventFacetLinks } from "./landing";
import { eventIcsPath, eventOgImagePath } from "./paths";
import type { EventCard, EventDetail } from "./queries";
import { SectionRender } from "./section-render";
import { eventCanonicalUrl } from "./share";

function RegistrationButton({
  registrationMode,
  registrationUrl,
  className,
}: {
  registrationMode: "url" | "none";
  registrationUrl: string | null;
  className?: string;
}) {
  if (registrationMode === "url" && isSafeHttpsUrl(registrationUrl)) {
    const domain = getHostname(registrationUrl);
    return (
      <a
        href={registrationUrl}
        target="_blank"
        rel="noopener noreferrer nofollow ugc"
        className={className ?? "btn-solid"}
      >
        {messages.eventDetail.registerOn} {domain}
      </a>
    );
  }

  return (
    <span className="inline-flex items-center rounded-full border border-line-strong px-4 py-2 text-sm text-fg-muted">
      {registrationMode === "none" ? messages.eventDetail.noRegistration : messages.eventDetail.registrationUnavailable}
    </span>
  );
}

export function EventDetailView({ event, ended = false, related = [] }: { event: EventDetail; ended?: boolean; related?: EventCard[] }) {
  const env = publicEnv();
  const siteUrl = env.NEXT_PUBLIC_SITE_URL;
  const mapUrl =
    event.mode === "online" ? null : buildMapUrl(event.venueName, event.address, event.city);
  const coverUrl = event.coverPath
    ? `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${event.coverPath}`
    : null;

  const breadcrumbItems: BreadcrumbItem[] = [
    { name: messages.eventDetail.breadcrumbHome, url: `${siteUrl}/` },
    ...(event.typeName ? [
      {
        name: event.typeName,
        url: `${siteUrl}/events/${encodeURIComponent(event.type)}`,
      },
    ] : []),
    ...(event.subtype && event.subtypeName
      ? [
          {
            name: event.subtypeName,
            url: `${siteUrl}/events/${encodeURIComponent(event.type)}/${encodeURIComponent(event.subtype)}`,
          },
        ]
      : []),
    { name: event.title, url: `${siteUrl}/e/${event.slug}` },
  ];

  const eventJsonLd = buildEventJsonLd({
    slug: event.slug,
    title: event.title,
    summary: event.summary,
    schemaOrgType: event.schemaOrgType,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    mode: event.mode,
    venueName: event.venueName,
    address: event.address,
    city: event.city,
    priceLkr: event.priceLkr,
    cancelledAt: event.cancelledAt,
    previousStartsAt: event.previousStartsAt,
    previousMode: event.previousMode,
    registrationUrl: event.registrationUrl,
    onlineUrl: event.onlineUrl,
    capacity: event.capacity,
    approvedAt: event.approvedAt,
    imageUrl: coverUrl ?? `${siteUrl}${eventOgImagePath(event.slug, event.updatedAt)}`,
    hostName: event.hostName,
    hostPageUrl: event.hostIsPage && event.hostHandle ? `${siteUrl}/p/${event.hostHandle}` : null,
    performers: event.performers,
    sponsors: event.sponsors,
    siteUrl,
  });

  const breadcrumbJsonLd = buildBreadcrumbJsonLd(breadcrumbItems);
  const hostHref = event.hostHandle
    ? event.hostIsPage
      ? `/p/${event.hostHandle}`
      : `/u/${event.hostHandle}`
    : null;
  const canonicalEventUrl = eventCanonicalUrl(event.slug);
  const calendarUrl = googleCalendarUrl({
    title: event.title,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    location: formatCalendarLocation({
      mode: event.mode,
      venueName: event.venueName,
      address: event.address,
      city: event.cityName ?? event.city,
    }),
    url: canonicalEventUrl,
  });

  return (
    <div className="event-detail-layout">
    <article className="event-detail flex min-w-0 flex-col">
      {/* SEC-8 / FR-EVT-6 / FR-SEO-12: Event + BreadcrumbList JSON-LD with < escaped */}
      <script type="application/ld+json">{serializeJsonLd(eventJsonLd)}</script>
      <script type="application/ld+json">{serializeJsonLd(breadcrumbJsonLd)}</script>

      {/* FR-EVT-4 / FR-EVT-6: Status banners */}
      {event.status === "pending" ? (
        <div
          role="status"
          className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning"
        >
          {messages.eventDetail.pendingBanner}
        </div>
      ) : null}
      {event.status === "rejected" ? (
        <div
          role="status"
          className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          {messages.eventDetail.rejectedBanner}
        </div>
      ) : null}
      {event.cancelledAt ? (
        <div
          role="status"
          className="rounded-lg border border-danger/50 bg-danger/15 px-4 py-3 text-sm font-medium text-danger"
        >
          {messages.eventDetail.cancelledBanner}
        </div>
      ) : null}
      {ended ? (
        <p className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-fg-soft">
          {messages.eventDetail.endedBanner(formatEventDateTimeSlt(event.endsAt))}
        </p>
      ) : null}

      {/* Header: type, subtype, topics, title, summary, host */}
      <header className="card event-detail-header">
        <div className="event-detail-header-content flex min-w-0 flex-col gap-4">
        <h1 className="text-3xl font-bold text-fg sm:text-4xl">{event.title}</h1>
        <p className="text-base text-fg-muted">{event.summary}</p>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-gold-400/15 px-2.5 py-0.5 font-medium text-gold-200">
            {event.typeName}
          </span>
          {event.subtypeName ? (
            <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-fg-muted">
              {event.subtypeName}
            </span>
          ) : null}
          {event.topics.map((topic) => (
            <span key={topic.slug} className="rounded-full border border-line px-2.5 py-0.5 text-fg-muted">
              {topic.name}
            </span>
          ))}
        </div>

        {event.hostName ? (
          <div className="flex flex-wrap items-center gap-2 text-sm text-fg">
            <span className="text-fg-muted">{messages.eventDetail.hostedBy}</span>
            {hostHref ? (
              <Link href={hostHref} className="font-medium text-gold-200 hover:underline">
                {event.hostName}
              </Link>
            ) : (
              <span className="font-medium">{event.hostName}</span>
            )}
            <VerifiedBadge verified={event.hostVerified} />
          </div>
        ) : null}

        {/* FR-RX-1, FR-RX-2: Interested/Going, only for the publicly live event */}
        {event.status === "approved" ? (
          <ReactionButtons
            eventId={event.id}
            interestedCount={event.interestedCount}
            goingCount={event.goingCount}
          />
        ) : null}

        {!ended ? (
          <div className="hidden pt-2 md:block">
            <RegistrationButton
              registrationMode={event.registrationMode}
              registrationUrl={event.registrationUrl}
            />
          </div>
        ) : null}

        {/* FR-CAL-1, FR-SHARE-1, FR-SHARE-2: Share for approved events; Add to calendar only before it ends */}
        {event.status === "approved" && !event.cancelledAt ? (
          <div className="flex flex-wrap items-start gap-2 pt-1">
            {!ended ? (
              <EventCalendarMenu
                title={event.title}
                icsPath={eventIcsPath(event.slug)}
                googleUrl={calendarUrl}
                variant="detail"
              />
            ) : null}
            <EventShareMenu title={event.title} url={canonicalEventUrl} variant="detail" />
          </div>
        ) : null}
        </div>
        <div className="event-detail-poster"><Image src={coverUrl ?? eventCardImage(event.slug)} alt={coverUrl ? `${event.title} · ${event.typeName}` : ""} width={600} height={600} unoptimized /></div>
      </header>

      {/* Core metadata grid (FR-EVT-1) */}
      <section className="card event-detail-facts">
        <h2>{messages.eventDetail.informationHeading}</h2>
        <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <p className="text-xs uppercase tracking-wide text-fg-muted">
            {messages.eventDetail.startsLabel}
          </p>
          <p className="mt-1 text-sm text-fg">{formatEventDateTimeSlt(event.startsAt)}</p>
        </div>

        <div>
          <p className="text-xs uppercase tracking-wide text-fg-muted">
            {messages.eventDetail.endsLabel}
          </p>
          <p className="mt-1 text-sm text-fg">{formatEventDateTimeSlt(event.endsAt)}</p>
        </div>

        <div>
          <p className="text-xs uppercase tracking-wide text-fg-muted">{messages.eventDetail.formatLabel}</p>
          <p className="mt-1 text-sm text-fg">{messages.eventDetail.formats[event.mode]}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-fg-muted">
            {event.mode === "online"
              ? messages.eventDetail.onlineLabel
              : messages.eventDetail.venueLabel}
          </p>
          {event.mode === "online" ? (
            isSafeHttpsUrl(event.onlineUrl) ? (
              <a
                href={event.onlineUrl}
                target="_blank"
                rel="noopener noreferrer nofollow ugc"
                className="mt-1 inline-block text-sm text-gold-400 underline hover:text-gold-200"
              >
                {messages.eventDetail.joinOnline}
              </a>
            ) : (
              <p className="mt-1 text-sm text-fg-muted">{messages.eventDetail.onlineLinkPending}</p>
            )
          ) : (
            <div className="mt-1 flex flex-wrap items-baseline gap-x-3 text-sm text-fg">
              <p>{[event.venueName, event.address, event.city].filter(Boolean).join(", ")}</p>
              {mapUrl ? (
                <a
                  href={mapUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow ugc"
                  className="inline-block text-xs text-gold-400 underline hover:text-gold-200"
                >
                  {messages.eventDetail.viewMap}
                </a>
              ) : null}
            </div>
          )}
        </div>

        {event.mode === "hybrid" && isSafeHttpsUrl(event.onlineUrl) ? (
          <div>
            <p className="text-xs uppercase tracking-wide text-fg-muted">{messages.eventDetail.onlineLabel}</p>
            <a href={event.onlineUrl} target="_blank" rel="noopener noreferrer nofollow ugc" className="mt-1 inline-block text-sm text-gold-400 underline hover:text-gold-200">{messages.eventDetail.joinOnline}</a>
          </div>
        ) : null}
        <div>
          <p className="text-xs uppercase tracking-wide text-fg-muted">
            {messages.eventDetail.priceLabel}
          </p>
          <p className="mt-1 text-sm text-fg">
            {event.priceLkr === null ? messages.eventDetail.priceNotSet : event.priceLkr > 0
              ? `LKR ${event.priceLkr.toLocaleString("en-LK")}` : messages.eventDetail.freePrice}
          </p>
        </div>

        {event.capacity ? (
          <div>
            <p className="text-xs uppercase tracking-wide text-fg-muted">
              {messages.eventDetail.capacityLabel}
            </p>
            <p className="mt-1 text-sm text-fg">{event.capacity}</p>
          </div>
        ) : null}

        {event.institutionName ? (
          <div>
            <p className="text-xs uppercase tracking-wide text-fg-muted">
              {messages.eventDetail.institutionLabel}
            </p>
            <p className="mt-1 text-sm text-fg">{event.institutionName}</p>
          </div>
        ) : null}
        </div>
      </section>

      {/* Safe Markdown Description (SEC-8) */}
      {event.descriptionMd ? (
        <section className="card flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-fg">{messages.eventDetail.aboutHeading}</h2>
          <SafeMarkdown content={event.descriptionMd} />
        </section>
      ) : null}

      {/* Tags */}
      {event.tags.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {event.tags.map((tag) => (
            <span key={tag} className="rounded-md bg-surface-2 px-2.5 py-1 text-xs text-fg-muted">
              #{tag}
            </span>
          ))}
        </div>
      ) : null}

      {/* FR-EVT-1: link to an external album of past editions; Techhub hosts no event photos */}
      {isSafeHttpsUrl(event.photoAlbumUrl) ? (
        <section className="card flex flex-col gap-2">
          <h2 className="text-lg font-semibold text-fg">{messages.eventDetail.photoAlbumHeading}</h2>
          <a
            href={event.photoAlbumUrl}
            target="_blank"
            rel="noopener noreferrer nofollow ugc"
            className="text-sm text-gold-400 underline hover:text-gold-200"
          >
            {messages.eventDetail.photoAlbumLink} {getHostname(event.photoAlbumUrl)}
          </a>
        </section>
      ) : null}

      {/* FR-TYPE-10: People, Schedule, Prizes, Organisations, FAQ sections */}
      <SectionRender event={event} />

      {/* FR-TYPE-10: Event Details Sections */}
      {Object.entries(event.details).length > 0 ? (
        <section className="card flex flex-col gap-4">
          <h2 className="text-lg font-semibold text-fg">{messages.eventDetail.sectionsHeading}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {Object.entries(event.details).map(([key, value]) => {
              // Labels come only from messages.subtypeFields (UI-4), never from other message groups.
              const label = Object.hasOwn(messages.subtypeFields, key)
                ? messages.subtypeFields[key as keyof typeof messages.subtypeFields]
                : key.replace(/_/g, " ");

              let displayValue = String(value);
              if (typeof value === "boolean") {
                displayValue = value ? messages.eventDetail.yes : messages.eventDetail.no;
              } else if (key === "submission_deadline" && typeof value === "string") {
                displayValue = formatEventDateTimeSlt(value);
              } else if (typeof value === "string" && isSafeHttpsUrl(value)) {
                return (
                  <div key={key} className="flex flex-col gap-1">
                    <p className="text-xs uppercase tracking-wide text-fg-muted">{label}</p>
                    <a href={value} target="_blank" rel="noopener noreferrer nofollow ugc" className="text-sm text-gold-400 underline hover:text-gold-200">
                      {value}
                    </a>
                  </div>
                );
              }

              return (
                <div key={key} className="flex flex-col gap-1">
                  <p className="text-xs uppercase tracking-wide text-fg-muted">{label}</p>
                  <p className="text-sm text-fg">{displayValue}</p>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* FR-VER-7: Report, only for the publicly live event (the DB trigger would reject others anyway) */}
      {event.status === "approved" ? (
        <div className="flex justify-end">
          <ReportEventButton eventId={event.id} />
        </div>
      ) : null}

      {/* FR-CMT-1..11: Comments, only for the publicly live event */}
      {event.status === "approved" ? (
        <CommentSection eventId={event.id} initialComments={event.comments} />
      ) : null}

      {/* FR-EVT-5: Sticky mobile bottom bar at 360px width */}
      {!ended ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-overlay p-3 backdrop-blur-md md:hidden">
          <div className="mx-auto flex max-w-3xl items-center justify-center">
            <RegistrationButton
              registrationMode={event.registrationMode}
              registrationUrl={event.registrationUrl}
              className="btn-solid w-full justify-center"
            />
          </div>
        </div>
      ) : null}
    </article>
    <aside className="event-detail-sidebar">
      {!ended ? (
        <section className="event-sidebar-panel event-sidebar-registration">
          <h2>{messages.eventDetail.registrationHeading}</h2>
          <p>{messages.eventDetail.formats[event.mode]}</p>
          <p className="event-sidebar-registration-date">{formatEventDateTimeSlt(event.startsAt)}</p>
          <RegistrationButton registrationMode={event.registrationMode} registrationUrl={event.registrationUrl} className="btn-solid w-full justify-center" />
        </section>
      ) : null}
      <nav className="event-sidebar-panel" aria-label={messages.landing.facetsHeading}>
        <h2>{messages.landing.facetsHeading}</h2>
        <div className="event-sidebar-facets">
          {eventFacetLinks(event).map((link) => (
            <Link key={link.path} href={link.path}>{link.name}</Link>
          ))}
        </div>
      </nav>
      {related.length > 0 ? (
        <section className="event-sidebar-panel" aria-labelledby="related-events-heading">
          <h2 id="related-events-heading">{messages.eventDetail.relatedEventsHeading}</h2>
          <div className="event-sidebar-list">
            {related.map((item) => (
              <Link key={item.slug} href={`/e/${item.slug}`} className="event-sidebar-event">
                <span className="event-sidebar-image"><Image src={item.coverPath ? `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${item.coverPath}` : eventCardImage(item.slug)} alt="" width={96} height={96} unoptimized /></span>
                <span><strong>{item.title}</strong><small>{item.subtypeName ?? item.typeName}</small></span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </aside>
    </div>
  );
}
