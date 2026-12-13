import { Fragment } from "react";
import Link from "next/link";
import { Avatar } from "@/lib/avatar";
import { messages } from "@/lib/messages/en";
import { VerifiedBadge } from "@/lib/verified-badge";
import { CardReactions } from "@/modules/engagement";
import { EventShareMenu } from "./event-card-share";
import { landingPath } from "./landing";
import { EventCover, coverUrlFor } from "./event-cover";
import { formatCardDetails, formatEventDay, formatEventTime } from "./format";
import { eventPath } from "./paths";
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


/** Organiser avatar: page logo, the submitter's avatar, or initials. Plain <img>: images.unoptimized. */
function HostAvatar({ event, urls }: { event: EventCard; urls: EventCardUrls }) {
  const src = event.hostLogoPath ? coverUrlFor(urls.storageUrl, event.hostLogoPath) : event.hostAvatarUrl ?? null;
  return <Avatar src={src} name={event.hostName ?? "?"} size={36} className="social-card-avatar" />;
}

/**
 * Feed card (UI spec §4): who's behind it first, then the cover with date and price, the title and
 * key facts, and an action bar with Interested / Going, comments and share. The title is a real
 * link so crawlers follow it; the cover links to the same page.
 */
export function EventCardView({ event, urls, focusTitle, post = false }: { event: EventCard; urls: EventCardUrls; focusTitle?: boolean; post?: boolean }) {
  const path = eventPath(event.slug);
  const url = eventCanonicalUrl(event.slug);
  const { price } = formatCardDetails(event);
  // In-person events show the city; online and hybrid show the format (the cover badge has price).
  const location = event.mode === "in_person" ? event.city : messages.search.modes[event.mode];
  const labels = messages.eventCard;
  const comments = event.commentCount ?? 0;
  return (
    <article className={post ? "social-card social-post" : "social-card"}>
      <header className="social-card-host">
        {event.hostHref ? <Link href={event.hostHref} prefetch={false} tabIndex={-1} aria-hidden="true"><HostAvatar event={event} urls={urls} /></Link> : <HostAvatar event={event} urls={urls} />}
        <div className="social-card-host-text">
          <span className="social-card-host-name">
            {event.hostHref && event.hostName ? <Link href={event.hostHref} prefetch={false}>{event.hostName}</Link> : <span>{event.hostName ?? labels.unknownHost}</span>}
            <VerifiedBadge verified={event.hostVerified} />
          </span>
          <span className="social-card-host-meta">{post && location ? `${event.typeName} · ${location}` : event.typeName}</span>
        </div>
      </header>
      {/* Post layout (home feed): the organiser's one-line summary reads like the post text. */}
      {post && event.summary ? <p className="social-post-text">{event.summary}</p> : null}
      {/* Notched frame: the cover sits inset with a cut-out corner holding the "open" button. Both
          links repeat the title link, so they stay out of the tab order and the accessibility tree. */}
      <div className="social-card-media">
        <Link href={path} prefetch={false} tabIndex={-1} aria-hidden="true" className="social-card-media-link">
          <EventCover coverUrl={coverUrlFor(urls.storageUrl, event.coverPath)} type={event.type} width={640} height={360} className="social-card-cover" />
        </Link>
        <time dateTime={event.startsAt} className="social-card-date">{dateBadge.format(new Date(event.startsAt))}</time>
        {event.priceLkr !== null && <span className="social-card-price">{price}</span>}
        <span className="social-card-notch">
          <Link href={path} prefetch={false} tabIndex={-1} aria-hidden="true" className="social-card-go">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9" /></svg>
          </Link>
        </span>
      </div>
      <div className="social-card-body">
        <h3 className="social-card-title"><Link ref={focusTitle ? focusEventLink : undefined} href={path} prefetch={false}>{event.title}</Link></h3>
        <p className="social-card-facts"><time dateTime={event.startsAt}>{formatEventDay(event.startsAt)} · {formatEventTime(event.startsAt)}</time>{location ? <> · <span>{location}</span></> : null}</p>
        {event.subtype && event.subtypeName ? (
          <Link href={landingPath({ type: event.type, subtype: event.subtype })} prefetch={false} className="social-card-subtype">{event.subtypeName}</Link>
        ) : null}
      </div>
      <footer className="social-card-actions">
        {event.id ? <CardReactions eventId={event.id} interestedCount={event.interestedCount ?? 0} goingCount={event.goingCount ?? 0} /> : null}
        <Link href={`${path}#comments`} prefetch={false} className="social-card-action" aria-label={labels.commentsLabel(comments)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" /></svg>
          <span>{labels.comment}</span>{comments > 0 && <span className="social-card-count">{comments >= 100 ? "99+" : comments}</span>}
        </Link>
        <span className="social-card-share"><EventShareMenu title={event.title} url={url} /></span>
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
