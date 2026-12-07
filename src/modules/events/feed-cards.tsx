import { Fragment } from "react";
import Image from "next/image";
import Link from "next/link";
import { messages } from "@/lib/messages/en";
import { VerifiedBadge } from "@/lib/verified-badge";
import { googleCalendarUrl } from "./calendar";
import { landingPath } from "./landing";
import { EventCardShare } from "./event-card-share";
import { formatEventDay, formatEventTime } from "./format";
import { eventPath } from "./paths";
import type { EventCard } from "./queries";

export type EventCardUrls = { siteUrl: string; storageUrl: string };

const placeholderSymbols: Readonly<Partial<Record<string, string>>> = {
  meetups: "◎",
  workshops: "⌘",
  hackathons: "</>",
  conferences: "◈",
  "career-fairs": "↗",
  webinars: "◉",
  networking: "∞",
  exhibitions: "▦",
};

const dateBadge = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Colombo",
});

function focusEventLink(link: HTMLAnchorElement | null) {
  link?.focus();
}

export function EventCardView({ event, urls, focusTitle }: { event: EventCard; urls: EventCardUrls; focusTitle?: boolean }) {
  const path = eventPath(event.slug);
  const url = `${urls.siteUrl}${path}`;
  const location = event.mode === "online" ? messages.home.online : event.city;
  const price = event.priceLkr ? `LKR ${event.priceLkr.toLocaleString("en-LK")}` : messages.home.free;
  const labels = messages.eventCard;
  const calendarUrl = googleCalendarUrl({ ...event, url, location: location ?? "" });

  return (
    <article className="event-card">
      <div className="event-card-media">
        <span aria-hidden="true" className="event-card-symbol">
          {placeholderSymbols[event.type] ?? "◇"}
        </span>
        {event.coverPath ? (
          <Image
            src={`${urls.storageUrl}/storage/v1/object/public/${event.coverPath}`}
            alt=""
            width={640}
            height={360}
            unoptimized
            loading="lazy"
            fetchPriority="low"
            className="event-card-cover"
          />
        ) : null}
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
        <div className="event-card-facts">
          <time dateTime={event.startsAt}>{formatEventTime(event.startsAt)}</time>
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
        <EventCardShare title={event.title} url={url} />
        <details className="relative z-10">
          <summary aria-label={labels.calendarLabel(event.title)} className="flex min-h-11 cursor-pointer list-none items-center rounded-md px-3 text-sm text-gold-200 hover:bg-gold-400/10">
            {labels.calendar}
          </summary>
          <div className="flex flex-wrap gap-1 px-1 pb-1">
            <a href={`${path}/calendar`} className="inline-flex min-h-11 items-center rounded px-2 text-sm text-fg-soft hover:underline">
              {labels.downloadCalendar}
            </a>
            <a href={calendarUrl} className="inline-flex min-h-11 items-center rounded px-2 text-sm text-fg-soft hover:underline">
              {labels.googleCalendar}
            </a>
          </div>
        </details>
      </div>
    </article>
  );
}

export function FeedCards({
  events,
  previousStart,
  urls,
  focusSlug,
}: {
  events: EventCard[];
  previousStart?: string;
  urls: EventCardUrls;
  focusSlug?: string;
}) {
  return events.map((event, index) => {
    const previous = events[index - 1]?.startsAt ?? previousStart;
    const day = formatEventDay(event.startsAt);
    const newDay = !previous || formatEventDay(previous) !== day;
    return (
      <Fragment key={event.slug}>
        {newDay ? <h3 className="feed-day">{day}</h3> : null}
        <EventCardView event={event} urls={urls} focusTitle={event.slug === focusSlug} />
      </Fragment>
    );
  });
}
