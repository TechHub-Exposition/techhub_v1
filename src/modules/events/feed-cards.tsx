import { Fragment } from "react";
import Image from "next/image";
import Link from "next/link";
import { messages } from "@/lib/messages/en";
import { VerifiedBadge } from "@/lib/verified-badge";
import { formatCalendarLocation, googleCalendarUrl } from "./calendar";
import { EventCalendarMenu } from "./event-calendar-menu";
import { EventShareMenu } from "./event-card-share";
import { landingPath } from "./landing";
import { eventCardImage, formatCardDetails, formatEventDay, formatEventTime } from "./format";
import { eventIcsPath, eventPath } from "./paths";
import type { EventCard } from "./queries";
import { eventCanonicalUrl } from "./share";

export type EventCardUrls = { storageUrl: string };

const dateBadge = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Colombo",
});

function focusEventLink(link: HTMLAnchorElement | null) {
  link?.focus();
}

function NotchedEventCard({ event, urls, focusTitle }: { event: EventCard; urls: EventCardUrls; focusTitle?: boolean }) {
  const path = eventPath(event.slug);
  const url = eventCanonicalUrl(event.slug);
  const { price } = formatCardDetails(event);
  const labels = messages.eventCard;
  const tagCount = event.tags?.length ?? 0;
  const calendarUrl = googleCalendarUrl({ title: event.title, startsAt: event.startsAt, endsAt: event.endsAt, url, location: formatCalendarLocation({ mode: event.mode, city: event.city }) });
  return (
    <article className="notched-event">
      <div className="notched-event-visual">
        <div className="notched-event-image">
          <Image src={event.coverPath ? `${urls.storageUrl}/storage/v1/object/public/${event.coverPath}` : eventCardImage(event.slug)} alt="" width={640} height={480} unoptimized loading="lazy" className="notched-event-cover" />
          <time dateTime={event.startsAt} className="notched-event-date">{dateBadge.format(new Date(event.startsAt))}</time>
        </div>
        <span className="notched-event-cut" aria-hidden="true" />
        <span className="notched-event-fillet notched-event-fillet-top" aria-hidden="true" />
        <span className="notched-event-fillet notched-event-fillet-left" aria-hidden="true" />
        <Link href={path} prefetch={false} aria-label={event.title} className="notched-event-arrow"><span aria-hidden="true">↗</span></Link>
      </div>
      <div className="notched-event-content">
        <h4><Link ref={focusTitle ? focusEventLink : undefined} href={path} prefetch={false}>{event.title}</Link></h4>
        {event.summary && <p className="notched-event-summary">{event.summary}</p>}
        <div className="notched-event-host">{event.hostHref && event.hostName ? <Link href={event.hostHref} prefetch={false}>{event.hostName}</Link> : <span>{event.hostName ?? labels.unknownHost}</span>} <VerifiedBadge verified={event.hostVerified} /></div>
        <div className="notched-event-facts">
          <div className="notched-event-fact-row"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4M16 3v4M3 10h18" /></svg><time dateTime={event.startsAt}>{dateBadge.format(new Date(event.startsAt))}</time><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg><time dateTime={event.startsAt}>{formatEventTime(event.startsAt)}</time></div>
          <div className="notched-event-fact-row"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{event.mode === "in_person" ? <><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></> : event.mode === "online" ? <><rect x="3" y="5" width="13" height="14" rx="2" /><path d="m16 10 5-3v10l-5-3" /></> : <><rect x="3" y="4" width="18" height="13" rx="2" /><circle cx="12" cy="10" r="2" /><path d="M8.5 15a3.5 3.5 0 0 1 7 0M9 20h6" /></>}</svg><span>{messages.search.modes[event.mode]}</span>{event.mode !== "online" && event.city && <><svg className="notched-location-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></svg><span>{event.city}</span></>}</div>
        </div>
        <div className="notched-event-footer">
          <div className="notched-event-tags"><span>{event.typeName}</span><span>{price}</span>{tagCount > 0 && <Link href={`${path}#event-description`} prefetch={false} aria-label={labels.additionalTags(tagCount)}>+{tagCount}</Link>}</div>
          <div className="notched-event-actions"><EventShareMenu title={event.title} url={url} /><EventCalendarMenu title={event.title} icsPath={eventIcsPath(event.slug)} googleUrl={calendarUrl} /></div>
        </div>
      </div>
    </article>
  );
}

export function EventCardView({ event, urls, focusTitle, flip = false }: { event: EventCard; urls: EventCardUrls; focusTitle?: boolean; flip?: boolean }) {
  if (flip) return <NotchedEventCard event={event} urls={urls} focusTitle={focusTitle} />;
  const path = eventPath(event.slug);
  const canonicalEventUrl = eventCanonicalUrl(event.slug);
  const { location, price } = formatCardDetails(event);
  const labels = messages.eventCard;
  const calendarUrl = googleCalendarUrl({
    ...event,
    url: canonicalEventUrl,
    location: formatCalendarLocation({ mode: event.mode, city: event.city }),
  });

  return (
    <article className="event-card">
      <div className="event-card-front">
      <div className="event-card-media">
          <Image
            src={event.coverPath ? `${urls.storageUrl}/storage/v1/object/public/${event.coverPath}` : eventCardImage(event.slug)}
            alt=""
            width={640}
            height={360}
            unoptimized
            loading="lazy"
            fetchPriority="low"
            className="event-card-cover"
          />
        <time dateTime={event.startsAt} className="event-card-date">
          {dateBadge.format(new Date(event.startsAt))}
        </time>
      </div>
      <div className="event-card-body">
        <div className="event-card-labels">
          <span>{event.typeName}</span>
          <span className="event-card-price">{price}</span>
        </div>
        <h4 className="event-card-title line-clamp-2 break-words">
          <Link
            ref={focusTitle ? focusEventLink : undefined}
            className="after:absolute after:inset-0 after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-gold-400"
            href={path}
            prefetch={false}
          >
            {event.title}
          </Link>
        </h4>
        {event.summary && <p className="event-card-summary">{event.summary}</p>}
        <div className="event-card-facts">
          <time dateTime={event.startsAt}>{formatEventDay(event.startsAt)} · {formatEventTime(event.startsAt)}</time>
          {location ? <span>{location}</span> : null}
        </div>
        <div className="event-card-host">
          {event.hostHref && event.hostName ? (
            <Link href={event.hostHref} prefetch={false} className="relative z-10 min-w-0 wrap-break-word hover:text-gold-200 hover:underline">
              {event.hostName}
            </Link>
          ) : <span className="min-w-0 wrap-break-word">{event.hostName ?? labels.unknownHost}</span>}
          <VerifiedBadge verified={event.hostVerified} />
        </div>
        {event.subtype && event.subtypeName ? (
          <Link
            href={landingPath({ type: event.type, subtype: event.subtype })}
            prefetch={false}
            className="chip event-card-subtype relative z-10 min-h-11 self-start hover:border-gold-400 hover:text-gold-200"
          >
            {event.subtypeName}
          </Link>
        ) : null}
      </div>
      <div className="event-card-actions">
        <EventShareMenu title={event.title} url={canonicalEventUrl} />
        <EventCalendarMenu
          title={event.title}
          icsPath={eventIcsPath(event.slug)}
          googleUrl={calendarUrl}
        />
      </div>
      </div>
    </article>
  );
}

export function FeedCards({
  events,
  previousStart,
  urls,
  focusSlug,
  grouped = true,
}: {
  events: EventCard[];
  previousStart?: string;
  urls: EventCardUrls;
  focusSlug?: string;
  grouped?: boolean;
}) {
  return events.map((event, index) => {
    const previous = events[index - 1]?.startsAt ?? previousStart;
    const day = formatEventDay(event.startsAt);
    const newDay = !previous || formatEventDay(previous) !== day;
    return (
      <Fragment key={event.slug}>
        {grouped && newDay ? <h3 className="feed-day">{day}</h3> : null}
        <EventCardView event={event} urls={urls} focusTitle={event.slug === focusSlug} flip={!grouped} />
      </Fragment>
    );
  });
}
