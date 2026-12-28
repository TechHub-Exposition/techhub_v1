import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { Avatar } from "@/lib/avatar";
import { messages } from "@/lib/messages/en";
import { VerifiedBadge } from "@/lib/verified-badge";
import { AddedByTechhubBadge } from "@/lib/added-by-techhub-badge";
import { CardReactions } from "@/modules/engagement";
import { EventShareMenu } from "./event-card-share";
import { landingPath } from "./landing";
import { EventCover, coverUrlFor } from "./event-cover";
import { sltDayKey } from "./calendar-month";
import { dateBlockParts, eventLength, formatCardDetails, formatEventDay, formatEventTime } from "./format";
import { lastDay, MIN_TIMELINE_DATES, registrationWindow } from "./key-dates";
import { KeyDatesTimeline } from "./key-dates-timeline";
import { EventSocialLinksRow } from "./event-social-links";
import { eventPath } from "./paths";
import { PostActions } from "./post-actions";
import { NextDateLine, PostCountdown } from "./post-status";
import type { EventCard } from "./queries";
import { getHostname } from "@/lib/safe-url";
import { eventCanonicalUrl } from "./share";

export type EventCardUrls = { storageUrl: string };

function focusEventLink(link: HTMLAnchorElement | null) {
  link?.focus();
}


/** Organiser avatar: page logo, the submitter's avatar, or initials. Plain <img>: images.unoptimized. */
function HostAvatar({ event, urls }: { event: EventCard; urls: EventCardUrls }) {
  const src = event.hostLogoPath ? coverUrlFor(urls.storageUrl, event.hostLogoPath) : event.hostAvatarUrl ?? null;
  return <Avatar src={src} name={event.hostName ?? "?"} size={36} className="social-card-avatar" />;
}

type EventCardProps = { event: EventCard; urls: EventCardUrls; focusTitle?: boolean; follow?: ReactNode };

function CardHost({ event, urls, follow, meta }: Pick<EventCardProps, "event" | "urls" | "follow"> & { meta: ReactNode }) {
  return (
    <header className="social-card-host">
      {event.hostHref ? <Link href={event.hostHref} prefetch={false} tabIndex={-1} aria-hidden="true"><HostAvatar event={event} urls={urls} /></Link> : <HostAvatar event={event} urls={urls} />}
      <div className="social-card-host-text">
        <span className="social-card-host-name">
          {event.hostHref && event.hostName ? <Link href={event.hostHref} prefetch={false}>{event.hostName}</Link> : <span>{event.hostName ?? messages.eventCard.unknownHost}</span>}
          <VerifiedBadge verified={event.hostVerified} />
          <AddedByTechhubBadge added={event.addedByTechhub} />
        </span>
        <span className="social-card-host-meta">{meta}</span>
      </div>
      {follow}
    </header>
  );
}

function CardMedia({ event, urls, date }: Pick<EventCardProps, "event" | "urls"> & { date?: string }) {
  const coverUrl = coverUrlFor(urls.storageUrl, event.coverPath);
  return (
    <Link href={eventPath(event.slug)} prefetch={false} tabIndex={-1} aria-hidden="true" className="social-card-media">
      {coverUrl && <EventCover coverUrl={coverUrl} type={event.type} width={640} height={360} className="social-card-backdrop" />}
      <EventCover coverUrl={coverUrl} type={event.type} width={640} height={360} className="social-card-cover" title={event.title} typeName={date && event.typeName} startsAt={date} />
      {event.ended && <span className="social-card-held">{messages.eventCard.held}</span>}
    </Link>
  );
}

function CommentLink({ event }: { event: EventCard }) {
  const comments = event.commentCount ?? 0;
  const labels = messages.eventCard;
  return (
    <Link href={`${eventPath(event.slug)}#comments`} prefetch={false} className="social-card-action social-card-comment" aria-label={comments > 0 ? labels.commentsLabel(comments) : labels.commentLabel}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" /></svg>
      <span>{labels.comment}</span>{comments > 0 && <span className="social-card-count">{comments >= 100 ? "99+" : comments}</span>}
    </Link>
  );
}

/** Event card (FR-DISC-2): a large post in the home feed, a compact card in grids. */
export function EventCardView({ post = false, ...props }: EventCardProps & { post?: boolean }) {
  return post ? <EventPost {...props} /> : <EventGridCard {...props} />;
}

function EventGridCard({ event, urls, focusTitle, follow }: EventCardProps) {
  const { ended = false, timeline = [], renderedAt = 0 } = event;
  const path = eventPath(event.slug);
  const { price, location } = formatCardDetails(event);
  const date = event.ongoing ? event.endsAt : event.startsAt;
  const labels = messages.eventCard;
  const registers = event.registrationMode === "url" && registrationWindow(timeline, renderedAt).state === "open";
  return (
    <article className="social-card" data-ended={ended || undefined} data-event-slug={event.slug}>
      <CardHost event={event} urls={urls} follow={follow} meta={event.typeName} />
      <CardMedia event={event} urls={urls} date={date} />
      <div className="social-card-body">
        <div className="social-card-heading">
          <h3 className="social-card-title">
            <Link ref={focusTitle ? focusEventLink : undefined} href={path} prefetch={false}>{event.title}</Link>
          </h3>
          {price !== null && (
            <span data-free={event.priceLkr === 0 || undefined} className="social-card-price">{price}</span>
          )}
        </div>
        <div className="social-card-facts">
          <time dateTime={date}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M8 3v4m8-4v4M3 10h18" /></svg>
            <span>{ended && <><strong>{labels.held}</strong> · </>}{event.ongoing && <><strong>{labels.ongoing}</strong> · {labels.ends} </>}{formatEventDay(date)} · <span className="event-time">{formatEventTime(date)}</span></span>
          </time>
          <span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></svg>
            {location}
          </span>
          {event.websiteUrl && (
            <a href={event.websiteUrl} target="_blank" rel="noopener noreferrer nofollow ugc" className="social-card-website" aria-label={messages.eventDetail.visitLabel(getHostname(event.websiteUrl))}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18-3-3-3-15 0-18Z" /></svg>
              <span>{getHostname(event.websiteUrl)}</span>
            </a>
          )}
        </div>
        {!ended && timeline.length > 0 && <NextDateLine timeline={timeline} renderedAt={renderedAt} />}
        {event.subtype && event.subtypeName ? (
          <Link href={landingPath({ type: event.type, subtype: event.subtype })} prefetch={false} className="social-card-subtype">{event.subtypeName}</Link>
        ) : null}
      </div>
      <footer className="social-card-actions">
        {event.id && !ended ? <CardReactions registrationHref={registers ? path + "#registration" : undefined} eventId={event.id} interestedCount={event.interestedCount ?? 0} goingCount={event.goingCount ?? 0} /> : null}
        <CommentLink event={event} />
        <EventShareMenu title={event.title} url={eventCanonicalUrl(event.slug)} variant="feed" />
      </footer>
    </article>
  );
}

/** A calendar-style date. Held events show the year, since "Jan 30" alone reads as upcoming. */
function DateBlock({ iso, year, extra }: { iso: string; year: boolean; extra?: boolean }) {
  const { month, day, weekday, year: y } = dateBlockParts(iso);
  return (
    <time dateTime={iso} className={extra ? "post-date post-date-extra" : "post-date"}>
      <span>{month}</span>
      <strong>{day}</strong>
      <small>{year ? y : weekday}</small>
    </time>
  );
}

function EventPost({ event, urls, focusTitle, follow }: EventCardProps) {
  const { ended = false, timeline = [], renderedAt = 0 } = event;
  const path = eventPath(event.slug);
  const labels = messages.eventCard;
  const { price } = formatCardDetails(event);
  const registrationUrl = event.registrationMode === "url" ? event.registrationUrl ?? null : null;
  const websiteUrl = event.websiteUrl ?? null;
  const social = <EventSocialLinksRow links={event.socialLinks ?? {}} />;
  const showTimeline = !ended && timeline.length >= MIN_TIMELINE_DATES;
  // Two date blocks: from the first key date to the event, or the first and last day of a longer event.
  const firstDate = showTimeline ? timeline[0].at : event.startsAt;
  const last = lastDay(event.endsAt);
  const severalDays = sltDayKey(last) !== sltDayKey(event.startsAt);
  // An event over several days shows its own first and last day; a key date only extends a single day.
  const from = !severalDays && sltDayKey(firstDate) < sltDayKey(event.startsAt) ? firstDate : null;
  const to = severalDays ? last : null;
  // Phones have room for one block: the start, or the last day once the event has started.
  const showLast = severalDays && Boolean(event.ongoing);
  const year = ended || [from, to].some((iso) => iso && dateBlockParts(iso).year !== dateBlockParts(event.startsAt).year);
  const facts = [
    event.prizeTotalLkr && [labels.prizes, `LKR ${event.prizeTotalLkr.toLocaleString("en-LK")}`],
    [labels.length, eventLength(event.startsAt, event.endsAt)],
    event.teamSize && [labels.team, labels.teamSize(event.teamSize.min, event.teamSize.max)],
    price !== null && [labels.entry, price],
  ].filter((fact): fact is string[] => Boolean(fact));
  const hasFacts = Boolean(event.prizeTotalLkr || event.teamSize);
  const place = event.mode !== "online" && event.city ? `${messages.search.modes[event.mode]}, ${event.city}` : messages.search.modes[event.mode];
  return (
    <article className="social-card social-post" data-ended={ended || undefined} data-timeline={showTimeline || undefined} data-event-slug={event.slug}>
      <CardHost event={event} urls={urls} follow={follow} meta={<>
        {event.typeName}
        {event.subtype && event.subtypeName ? <> · <Link href={landingPath({ type: event.type, subtype: event.subtype })} prefetch={false}>{event.subtypeName}</Link></> : null}
      </>} />
      <CardMedia event={event} urls={urls} />
      <div className="post-head">
        <div className="post-dates">
          {from && <><DateBlock iso={from} year={year} extra /><span className="post-date-extra">{labels.dateTo}</span></>}
          <DateBlock iso={event.startsAt} year={year} extra={showLast} />
          {to && <><span className="post-date-extra">{labels.dateTo}</span><DateBlock iso={to} year={year} extra={!showLast} /></>}
        </div>
        <div className="post-head-text">
          <h3 className="social-card-title">
            <Link ref={focusTitle ? focusEventLink : undefined} href={path} prefetch={false}>{event.title}</Link>
          </h3>
          <p className="post-where">
            {!showLast && <span>{formatEventTime(event.startsAt)}</span>}
            <span>{place}</span>
            {price !== null && <span data-free={event.priceLkr === 0 || undefined}>{price}</span>}
          </p>
          {ended ? <p className="post-countdown"><span>{labels.held}</span></p> : (
            <PostCountdown startsAt={event.startsAt} endsAt={event.endsAt} timeline={timeline} renderedAt={renderedAt} registers={Boolean(registrationUrl)} />
          )}
        </div>
        {/* A visual cue that covers the whole row; keyboards and screen readers use the title link. */}
        <Link href={path} prefetch={false} tabIndex={-1} aria-hidden="true" className="post-open">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        </Link>
      </div>
      {showTimeline ? <KeyDatesTimeline dates={timeline} renderedAt={renderedAt} /> : !ended && timeline.length > 0 && <NextDateLine timeline={timeline} renderedAt={renderedAt} />}
      {hasFacts && !ended ? (
        <dl className="post-facts">
          {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      ) : event.summary ? <p className="social-post-text">{event.summary}</p> : null}
      {event.id && !ended ? (
        <PostActions eventId={event.id} href={path} websiteUrl={websiteUrl} registrationUrl={registrationUrl} social={social} timeline={timeline} renderedAt={renderedAt} interestedCount={event.interestedCount ?? 0} goingCount={event.goingCount ?? 0}>
          <CommentLink event={event} />
          <EventShareMenu title={event.title} url={eventCanonicalUrl(event.slug)} variant="feed" />
        </PostActions>
      ) : (
        <div className="post-actions">
          <div className="post-buttons">
            {websiteUrl ? (
              <a href={websiteUrl} target="_blank" rel="noopener noreferrer nofollow ugc" className="post-btn post-btn-line" aria-label={messages.eventDetail.visitLabel(getHostname(websiteUrl))}>{labels.website}</a>
            ) : (
              <Link href={path} prefetch={false} className="post-btn post-btn-line">{labels.viewEvent}</Link>
            )}
            {social}
          </div>
          <div className="post-quiet">
            <CommentLink event={event} />
            <EventShareMenu title={event.title} url={eventCanonicalUrl(event.slug)} variant="feed" />
          </div>
        </div>
      )}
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
        <EventCardView event={event} urls={urls} focusTitle={event.slug === focusSlug} />
      </Fragment>
    );
  });
}
