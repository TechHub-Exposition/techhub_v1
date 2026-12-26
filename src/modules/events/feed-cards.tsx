import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { Avatar } from "@/lib/avatar";
import { messages } from "@/lib/messages/en";
import { VerifiedBadge } from "@/lib/verified-badge";
import { AddedByTechhubBadge } from "@/lib/added-by-techhub-badge";
import { CardReactions } from "@/modules/engagement";
import { EventShareMenu } from "./event-card-share";
import { landingPath } from "./landing";
import { CardArrow } from "./card-arrow";
import { EventCover, coverUrlFor } from "./event-cover";
import { formatCardDetails, formatEventDay, formatEventTime } from "./format";
import { eventPath } from "./paths";
import type { EventCard } from "./queries";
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

export function EventCardView({ event, urls, focusTitle, follow, post = false }: { event: EventCard; urls: EventCardUrls; focusTitle?: boolean; follow?: ReactNode; post?: boolean }) {
  const { ended = false } = event;
  const path = eventPath(event.slug);
  const url = eventCanonicalUrl(event.slug);
  const { price, location } = formatCardDetails(event);
  const date = event.ongoing ? event.endsAt : event.startsAt;
  const labels = messages.eventCard;
  const comments = event.commentCount ?? 0;
  const coverUrl = coverUrlFor(urls.storageUrl, event.coverPath);
  return (
    <article className={post ? "social-card social-post" : "social-card"} data-ended={ended || undefined} data-event-slug={event.slug}>
      <header className="social-card-host">
        {event.hostHref ? <Link href={event.hostHref} prefetch={false} tabIndex={-1} aria-hidden="true"><HostAvatar event={event} urls={urls} /></Link> : <HostAvatar event={event} urls={urls} />}
        <div className="social-card-host-text">
          <span className="social-card-host-name">
            {event.hostHref && event.hostName ? <Link href={event.hostHref} prefetch={false}>{event.hostName}</Link> : <span>{event.hostName ?? labels.unknownHost}</span>}
            <VerifiedBadge verified={event.hostVerified} />
            <AddedByTechhubBadge added={event.addedByTechhub} />
          </span>
          <span className="social-card-host-meta">{event.typeName}</span>
        </div>
        {follow}
      </header>
      <Link href={path} prefetch={false} tabIndex={-1} aria-hidden="true" className="social-card-media">
        {coverUrl && <EventCover coverUrl={coverUrl} type={event.type} width={640} height={360} className="social-card-backdrop" />}
        <EventCover coverUrl={coverUrl} type={event.type} width={640} height={360} className="social-card-cover" title={event.title} typeName={event.typeName} startsAt={date} />
        {ended && <span className="social-card-held">{messages.eventCard.held}</span>}
        <CardArrow />
      </Link>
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
        </div>
        {post && event.summary ? <p className="social-post-text">{event.summary}</p> : null}
        {event.subtype && event.subtypeName ? (
          <Link href={landingPath({ type: event.type, subtype: event.subtype })} prefetch={false} className="social-card-subtype">{event.subtypeName}</Link>
        ) : null}
      </div>
      <footer className="social-card-actions">
        {event.id && !ended ? <CardReactions registrationHref={event.registrationMode === "url" ? path + "#registration" : undefined} eventId={event.id} interestedCount={event.interestedCount ?? 0} goingCount={event.goingCount ?? 0} /> : null}
        <Link href={`${path}#comments`} prefetch={false} className="social-card-action" aria-label={labels.commentsLabel(comments)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" /></svg>
          <span>{labels.comment}</span>{comments > 0 && <span className="social-card-count">{comments >= 100 ? "99+" : comments}</span>}
        </Link>
        <EventShareMenu title={event.title} url={url} variant="feed" />
      </footer>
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
