import { MobileRegistration } from "./mobile-registration";
import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar } from "@/lib/avatar";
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
import { buildMapUrl, endedEventWebsite, getHostname, isSafeHttpsUrl } from "@/lib/safe-url";
import { VerifiedBadge } from "@/lib/verified-badge";
import { AddedByTechhubBadge } from "@/lib/added-by-techhub-badge";
import { formatCalendarLocation, googleCalendarUrl } from "./calendar";
import { EventCalendarMenu } from "./event-calendar-menu";
import { EventShareMenu } from "./event-card-share";
import { EventSocialLinksRow } from "./event-social-links";
import { EVENT_SOCIAL_KEYS } from "./field-rules";
import { MIN_TIMELINE_DATES, buildTimeline } from "./key-dates";
import { KeyDatesTimeline } from "./key-dates-timeline";
import { RegistrationGate } from "./registration-gate";
import { EventCover, coverUrlFor } from "./event-cover";
import { eventDescriptionPreview } from "./description-preview";
import { formatEventDay } from "./format";
import { eventFacetLinks } from "./landing";
import { eventIcsPath, ogImageForType } from "./paths";
import type { EventDetail, SimilarEvent } from "./queries";
import { SectionRender } from "./section-render";
import { eventCanonicalUrl } from "./share";

function FactIcon({ name, mode }: { name: "date" | "mode" | "location" | "price" | "people" | "institution"; mode?: EventDetail["mode"] }) {
  return <svg className="event-fact-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{name === "date" ? <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4M16 3v4M3 10h18" /></> : name === "mode" ? (mode === "in_person" ? <><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></> : mode === "online" ? <><rect x="3" y="5" width="13" height="14" rx="2" /><path d="m16 10 5-3v10l-5-3" /></> : <><rect x="3" y="4" width="18" height="13" rx="2" /><circle cx="12" cy="10" r="2" /><path d="M8.5 15a3.5 3.5 0 0 1 7 0M9 20h6" /></>) : name === "location" ? <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></> : name === "price" ? <><path d="M20 12 12 20l-9-9V4h7z" /><circle cx="7.5" cy="8.5" r="1" /></> : name === "people" ? <><circle cx="9" cy="8" r="3" /><path d="M3 20a6 6 0 0 1 12 0M17 11a3 3 0 1 0-1-5.8M17 14a5 5 0 0 1 4 5" /></> : <><path d="m3 9 9-5 9 5M5 10v8m5-8v8m4-8v8m5-8v8M3 20h18" /></>}</svg>;
}

function RegistrationButton({
  registrationMode,
  registrationUrl,
  className,
  past = false,
  showDomain = true,
}: {
  registrationMode: "url" | "none";
  registrationUrl: string | null;
  className?: string;
  /** The event is over: the site is still worth a visit, but there is nothing to register for. */
  past?: boolean;
  /** FR-EVT-2: the destination is always shown; false only where the note beside it names the domain. */
  showDomain?: boolean;
}) {
  if (registrationMode === "url" && isSafeHttpsUrl(registrationUrl)) {
    const domain = getHostname(registrationUrl);
    return (
      <a
        href={registrationUrl}
        target="_blank"
        rel="noopener noreferrer nofollow ugc"
        className={className ?? "btn-solid"}
        aria-label={past ? undefined : messages.eventDetail.registerLabel(domain)}
      >
        {past ? `${messages.eventDetail.visit} ${domain}` : showDomain ? messages.eventDetail.registerOn(domain) : messages.eventDetail.register}
      </a>
    );
  }

  return (
    <span className="inline-flex items-center rounded-full border border-line-strong px-4 py-2 text-sm text-fg-muted">
      {registrationMode === "none" ? messages.eventDetail.noRegistration : messages.eventDetail.registrationUnavailable}
    </span>
  );
}

/** FR-EVT-8: the event's own website, where the full details are. Leads the page when there is one. */
function WebsiteButton({ url, className }: { url: string; className: string }) {
  const domain = getHostname(url);
  return (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow ugc" className={className} aria-label={messages.eventDetail.visitLabel(domain)}>
      {messages.eventDetail.visit} {domain}
    </a>
  );
}

/** FR-SER-2: the series an event belongs to, when an event_series page hosts it. */
export type EventSeriesLink = { name: string; handle: string; editions: number };

export function EventDetailView({
  event,
  ended = false,
  ongoing = false,
  similar = [],
  hostAction = null,
  series = null,
}: {
  event: EventDetail;
  ended?: boolean;
  ongoing?: boolean;
  similar?: SimilarEvent[];
  hostAction?: ReactNode;
  series?: EventSeriesLink | null;
}) {
  const env = publicEnv();
  const cityName = event.cityName ?? event.city;
  const overviewDate = ongoing
    ? `${messages.eventCard.ongoing} · ${messages.eventCard.ends} ${formatEventDateTimeSlt(event.endsAt)}`
    : formatEventDateTimeSlt(event.startsAt);
  const deadline = event.details?.submission_deadline;
  const timeline = buildTimeline({ startsAt: event.startsAt, endsAt: event.endsAt, details: event.details, keyDates: event.keyDates ?? [] });
  const renderedAt = new Date().getTime();
  const headerCta = !ended && !event.cancelledAt && event.registrationMode === "url" && isSafeHttpsUrl(event.registrationUrl);
  const website = isSafeHttpsUrl(event.socialLinks.website) ? event.socialLinks.website : null;
  const registersOnWebsite = event.registrationUrl === website;
  const pastWebsite = !website && ended && !event.cancelledAt && event.registrationMode === "url" ? endedEventWebsite(event.registrationUrl) : null;
  const siteUrl = env.NEXT_PUBLIC_SITE_URL;
  const mapUrl =
    event.mode === "online" ? null : buildMapUrl(event.venueName, event.address, cityName);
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
    city: cityName,
    priceLkr: event.priceLkr,
    cancelledAt: event.cancelledAt,
    previousStartsAt: event.previousStartsAt,
    previousMode: event.previousMode,
    registrationUrl: event.registrationUrl,
    onlineUrl: event.onlineUrl,
    sameAs: [website, ...EVENT_SOCIAL_KEYS.map((key) => event.socialLinks[key])],
    capacity: event.capacity,
    approvedAt: event.approvedAt,
    imageUrl: coverUrl ?? `${siteUrl}${ogImageForType(event.type)}`,
    hostName: event.hostName,
    hostPageUrl: event.hostIsPage && event.hostHandle ? `${siteUrl}/p/${event.hostHandle}` : null,
    performers: event.performers,
    sponsors: event.sponsors,
    series: series ? { name: series.name, url: `${siteUrl}/p/${series.handle}` } : null,
    siteUrl,
  });

  const breadcrumbJsonLd = buildBreadcrumbJsonLd(breadcrumbItems);
  const hostHref = event.hostHandle
    ? event.hostIsPage
      ? `/p/${event.hostHandle}`
      : `/u/${event.hostHandle}`
    : null;
  const hostAvatarSrc = event.hostLogoPath ? coverUrlFor(env.NEXT_PUBLIC_SUPABASE_URL, event.hostLogoPath) : event.hostAvatarUrl;
  const canonicalEventUrl = eventCanonicalUrl(event.slug);
  const descriptionPreview = eventDescriptionPreview(event.descriptionMd);
  const calendarUrl = googleCalendarUrl({
    title: event.title,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    location: formatCalendarLocation({
      mode: event.mode,
      venueName: event.venueName,
      address: event.address,
      city: cityName,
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
        {event.hostName ? (
          <div className="event-detail-host">
            {hostHref ? <Link href={hostHref} tabIndex={-1} aria-hidden="true"><Avatar src={hostAvatarSrc} name={event.hostName} size={44} /></Link> : <Avatar src={hostAvatarSrc} name={event.hostName} size={44} />}
            <div className="event-detail-host-text">
              <span className="event-detail-host-label">{messages.eventDetail.hostedBy}</span>
              <span className="event-detail-host-name">
                {hostHref ? <Link href={hostHref}>{event.hostName}</Link> : <span>{event.hostName}</span>}
                <VerifiedBadge verified={event.hostVerified} />
                <AddedByTechhubBadge added={event.addedByTechhub} />
              </span>
            </div>
            {hostAction ? <div className="event-detail-host-action">{hostAction}</div> : null}
          </div>
        ) : null}
        {series ? (
          <Link href={`/p/${series.handle}`} className="event-detail-series">
            {messages.series.partOf(series.name, series.editions)}
          </Link>
        ) : null}
        <h1 className="text-3xl font-bold text-fg sm:text-4xl">{event.title}</h1>
        <div className="event-detail-overview">
          <time dateTime={ongoing ? event.endsAt : event.startsAt}>
            <FactIcon name="date" />
            {overviewDate}
          </time>
          <span><FactIcon name="location" />{event.mode === "online" ? messages.eventDetail.formats.online : event.venueName || cityName || messages.eventDetail.formats[event.mode]}</span>
          {event.priceLkr !== null && <span><FactIcon name="price" />{event.priceLkr ? `LKR ${event.priceLkr.toLocaleString("en-LK")}` : messages.eventDetail.freePrice}</span>}
        </div>
        {!event.cancelledAt && typeof deadline === "string" && Number.isFinite(Date.parse(deadline)) && (
          <p className="text-sm text-fg">
            <strong>{messages.eventDetail.entryDeadline}</strong>{" · "}
            <time dateTime={deadline}>{formatEventDateTimeSlt(deadline)}</time>
          </p>
        )}

        {/* Outbound first: the organiser's site has the full details, so registration leads the header. */}
        {website ? (
          <div id="registration" className="event-detail-cta scroll-mt-24">
            <div className="event-detail-cta-row">
              <WebsiteButton url={website} className="btn-solid event-detail-cta-btn" />
              {headerCta && !registersOnWebsite && (
                <RegistrationGate timeline={timeline} renderedAt={renderedAt}>
                  <RegistrationButton registrationMode="url" registrationUrl={event.registrationUrl} showDomain={false} className="btn-secondary event-detail-cta-btn" />
                </RegistrationGate>
              )}
              <EventSocialLinksRow links={event.socialLinks} />
            </div>
            {headerCta && (
              <RegistrationGate timeline={timeline} renderedAt={renderedAt} otherwise={<></>}>
                <span className="event-detail-cta-note">{(registersOnWebsite ? messages.eventDetail.registerOnWebsiteNote : messages.eventDetail.registerOpensNote)(getHostname(event.registrationUrl ?? ""))}</span>
              </RegistrationGate>
            )}
          </div>
        ) : headerCta ? (
          <div id="registration" className="event-detail-cta scroll-mt-24">
            <RegistrationGate timeline={timeline} renderedAt={renderedAt} otherwise={
              <RegistrationButton registrationMode="url" registrationUrl={event.registrationUrl} past className="btn-secondary event-detail-cta-btn" />
            }>
              <RegistrationButton registrationMode={event.registrationMode} registrationUrl={event.registrationUrl} showDomain={false} className="btn-solid event-detail-cta-btn" />
              <span className="event-detail-cta-note">{messages.eventDetail.registerNote(getHostname(event.registrationUrl ?? ""))}</span>
            </RegistrationGate>
          </div>
        ) : null}

        {/* After the event the site still has photos, winners and the next edition, so keep the link. */}
        {pastWebsite ? (
          <div className="event-detail-cta">
            <RegistrationButton registrationMode="url" registrationUrl={pastWebsite} past className="btn-solid event-detail-cta-btn" />
          </div>
        ) : null}

        {/* FR-RX-1, FR-RX-2: Interested/Going, only for the publicly live event */}
        {event.status === "approved" && !event.cancelledAt && !ended ? (
          <div className="event-detail-reactions">
            <ReactionButtons externalRegistration={headerCta} eventId={event.id} interestedCount={event.interestedCount} goingCount={event.goingCount} />
          </div>
        ) : null}

        <p className="text-base text-fg-muted">{event.summary}</p>
        {website ? null : <EventSocialLinksRow links={event.socialLinks} />}
        {event.addedByTechhub ? (
          <p className="event-detail-added-note" data-testid="added-by-techhub-note">
            {messages.addedByTechhub.eventNote}{" "}
            <Link href="/contact" className="underline hover:text-fg">{messages.addedByTechhub.claimLink}</Link>
          </p>
        ) : null}
        <div className="event-detail-chips flex flex-wrap items-center gap-2 text-xs">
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
          {event.tags.map((tag) => <span key={tag} className="rounded-full border border-line px-2.5 py-0.5 text-fg-muted">#{tag}</span>)}
        </div>
        </div>
        <div className="event-detail-media">
          <div className="event-detail-poster"><EventCover coverUrl={coverUrl} type={event.type} alt={coverUrl ? `${event.title} · ${event.typeName}` : ""} width={600} height={600} lazy={false} title={event.title} typeName={event.typeName} startsAt={event.startsAt} /></div>
          {event.status === "approved" && !event.cancelledAt && <div className="event-detail-media-actions">
            <EventShareMenu title={event.title} url={canonicalEventUrl} />
            {!ended && <EventCalendarMenu title={event.title} icsPath={eventIcsPath(event.slug)} googleUrl={calendarUrl} />}
          </div>}
        </div>
      </header>

      {/* FR-TYPE-20: the milestones around the event. The header already shows a lone entry deadline. */}
      {!event.cancelledAt && timeline.length >= MIN_TIMELINE_DATES ? (
        <section className="card event-detail-key-dates">
          <h2>{messages.keyDates.heading}</h2>
          <KeyDatesTimeline dates={timeline} renderedAt={renderedAt} expanded />
        </section>
      ) : null}

      {/* Core metadata grid (FR-EVT-1) */}
      <section className="card event-detail-facts">
        <h2>{messages.eventDetail.informationHeading}</h2>
        <div className="grid gap-5 sm:grid-cols-2">
        <div className="event-fact"><FactIcon name="date" /><div>
          <p className="text-xs uppercase tracking-wide text-fg-muted">
            {messages.eventDetail.startsLabel}
          </p>
          <p className="mt-1 text-sm text-fg">{formatEventDateTimeSlt(event.startsAt)}</p>
        </div></div>

        <div className="event-fact"><FactIcon name="date" /><div>
          <p className="text-xs uppercase tracking-wide text-fg-muted">
            {messages.eventDetail.endsLabel}
          </p>
          <p className="mt-1 text-sm text-fg">{formatEventDateTimeSlt(event.endsAt)}</p>
        </div></div>

        <div className="event-fact"><FactIcon name="mode" mode={event.mode} /><div>
          <p className="text-xs uppercase tracking-wide text-fg-muted">{messages.eventDetail.formatLabel}</p>
          <p className="mt-1 text-sm text-fg">{messages.eventDetail.formats[event.mode]}</p>
        </div></div>
        <div className="event-fact"><FactIcon name="location" /><div>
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
              <p>{[event.venueName, event.address, cityName].filter(Boolean).join(", ")}</p>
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
        </div></div>

        {event.mode === "hybrid" && isSafeHttpsUrl(event.onlineUrl) ? (
          <div className="event-fact"><FactIcon name="mode" mode="online" /><div>
            <p className="text-xs uppercase tracking-wide text-fg-muted">{messages.eventDetail.onlineLabel}</p>
            <a href={event.onlineUrl} target="_blank" rel="noopener noreferrer nofollow ugc" className="mt-1 inline-block text-sm text-gold-400 underline hover:text-gold-200">{messages.eventDetail.joinOnline}</a>
          </div></div>
        ) : null}
        {event.priceLkr !== null && (
          <div className="event-fact"><FactIcon name="price" /><div>
            <p className="text-xs uppercase tracking-wide text-fg-muted">{messages.eventDetail.priceLabel}</p>
            <p className="mt-1 text-sm text-fg">
              {event.priceLkr === 0 ? messages.eventDetail.freePrice : `LKR ${event.priceLkr.toLocaleString("en-LK")}`}
            </p>
          </div></div>
        )}

        {event.capacity ? (
          <div className="event-fact"><FactIcon name="people" /><div>
            <p className="text-xs uppercase tracking-wide text-fg-muted">
              {messages.eventDetail.capacityLabel}
            </p>
            <p className="mt-1 text-sm text-fg">{event.capacity}</p>
          </div></div>
        ) : null}

        {event.institutionName ? (
          <div className="event-fact"><FactIcon name="institution" /><div>
            <p className="text-xs uppercase tracking-wide text-fg-muted">
              {messages.eventDetail.institutionLabel}
            </p>
            <p className="mt-1 text-sm text-fg">{event.institutionName}</p>
          </div></div>
        ) : null}
        </div>
      </section>

      {/* Safe Markdown Description (SEC-8) */}
      {event.descriptionMd ? (
        <section id="event-description" className="card event-description flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-fg">{messages.eventDetail.aboutHeading}</h2>
          {descriptionPreview ? <div className="event-description-expandable"><div className="event-description-preview"><SafeMarkdown content={descriptionPreview} /></div><details><summary><span className="event-show-more">{messages.eventCard.showMore}</span><span className="event-show-less">{messages.eventCard.showLess}</span></summary><SafeMarkdown content={event.descriptionMd} /></details></div> : <SafeMarkdown content={event.descriptionMd} />}
        </section>
      ) : null}

      {!event.descriptionMd && event.tags.length > 0 ? <span id="event-description" /> : null}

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

      {/* FR-VER-7: Report, only for the publicly live event (the DB trigger would reject others anyway) */}
      {event.status === "approved" ? (
        <div className="flex justify-end">
          <ReportEventButton eventId={event.id} />
        </div>
      ) : null}

      {/* FR-CMT-1..11: Comments, only for the publicly live event */}
      {event.status === "approved" ? (
        <div id="comments" className="event-comments-anchor"><CommentSection eventId={event.id} initialComments={event.comments} /></div>
      ) : null}

      {website && !ended && !event.cancelledAt && event.status === "approved" ? (
        <MobileRegistration endsAt={event.endsAt}>
          <WebsiteButton url={website} className="btn-solid min-h-11 min-w-0 flex-1 justify-center break-all text-center" />
        </MobileRegistration>
      ) : headerCta && event.status === "approved" && (
        <RegistrationGate timeline={timeline} renderedAt={renderedAt}>
        <MobileRegistration endsAt={event.endsAt}>
          {event.priceLkr !== null && (
            <strong className="shrink-0 text-sm text-gold-200">
              {event.priceLkr === 0 ? messages.eventDetail.freePrice : `LKR ${event.priceLkr.toLocaleString("en-LK")}`}
            </strong>
          )}
          <RegistrationButton registrationMode={event.registrationMode} registrationUrl={event.registrationUrl}
            className="btn-solid min-h-11 min-w-0 flex-1 justify-center break-all text-center" />
        </MobileRegistration>
        </RegistrationGate>
      )}
    </article>
    <aside className="event-detail-sidebar">
      {!ended && !event.cancelledAt ? (
        <section className="event-sidebar-panel event-sidebar-registration">
          <h2>{messages.eventDetail.registrationHeading}</h2>
          <p>{messages.eventDetail.formats[event.mode]}</p>
          <p className="event-sidebar-registration-date">{overviewDate}</p>
          {/* The header already leads with the outbound link; don't repeat it side by side. */}
          {headerCta ? null : <RegistrationButton registrationMode={event.registrationMode} registrationUrl={event.registrationUrl} className="btn-solid w-full justify-center" />}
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
      {similar.length > 0 ? (
        <section className="event-sidebar-panel" aria-labelledby="similar-events-heading">
          <h2 id="similar-events-heading">{messages.eventDetail.similarEventsHeading}</h2>
          <div className="event-sidebar-list">
            {similar.map((item) => (
              <Link key={item.slug} href={`/e/${item.slug}`} className="event-sidebar-event">
                <span className="event-sidebar-image"><EventCover coverUrl={coverUrlFor(env.NEXT_PUBLIC_SUPABASE_URL, item.coverPath)} type={item.type} width={96} height={96} title={item.title} /></span>
                <span><strong>{item.title}</strong><small>{item.subtypeName ?? item.typeName} · {formatEventDay(item.startsAt)}</small></span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </aside>
    </div>
  );
}
