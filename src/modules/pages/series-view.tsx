import Link from "next/link";
import { formatEventDateTimeSlt, formatSltDayHeading } from "@/lib/format-slt";
import { messages } from "@/lib/messages/en";
import { getHostname, isSafeHttpsUrl } from "@/lib/safe-url";
import { EventCardView, eventPath, type EventCard, type EventDetail } from "@/modules/events";
import type { SeriesEdition } from "./series-queries";

const s = messages.series;

/** FR-SER-1 / FR-SER-5: the primary action on a series page is the organiser's website. */
export function SeriesWebsiteButton({ url }: { url: string | null | undefined }) {
  if (!isSafeHttpsUrl(url)) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow ugc" className="btn-solid">
      {s.visitWebsite} {getHostname(url)}
    </a>
  );
}

function whereLabel(event: EventDetail): string {
  if (event.mode === "online") return s.online;
  const place = [event.venueName, event.cityName ?? event.city].filter(Boolean).join(", ");
  return event.mode === "hybrid" ? [place, s.online].filter(Boolean).join(" · ") : place;
}

/** FR-SER-1: "Next edition" card plus "This edition" core facts with the organiser's button. */
export function SeriesNextEdition({
  card,
  event,
  storageUrl,
}: {
  card: EventCard | null;
  event: EventDetail | null;
  storageUrl: string;
}) {
  const website = event?.socialLinks.website;
  const registrationUrl = event?.registrationMode === "url" ? event.registrationUrl : null;
  const outboundUrl = isSafeHttpsUrl(website) ? website : isSafeHttpsUrl(registrationUrl) ? registrationUrl : null;
  return (
    <section className="series-next" aria-labelledby="series-next-heading">
      <h2 id="series-next-heading" className="text-xl font-bold text-fg">
        {s.nextEdition}
      </h2>
      {card && event ? (
        <div className="series-next-grid">
          <EventCardView event={card} urls={{ storageUrl }} />
          <div className="card series-facts">
            <h3 className="text-lg font-bold text-fg">{s.thisEdition}</h3>
            <dl>
              <div>
                <dt>{s.when}</dt>
                <dd>
                  <time dateTime={event.startsAt}>{formatEventDateTimeSlt(event.startsAt)}</time>
                </dd>
              </div>
              <div>
                <dt>{s.where}</dt>
                <dd>{whereLabel(event)}</dd>
              </div>
              <div>
                <dt>{s.price}</dt>
                <dd>{event.priceLkr ? s.lkr(event.priceLkr) : s.free}</dd>
              </div>
            </dl>
            <div className="flex flex-wrap gap-2">
              {outboundUrl ? (
                <a href={outboundUrl} target="_blank" rel="noopener noreferrer nofollow ugc" className="btn-solid">
                  {s.visit} {getHostname(outboundUrl)}
                </a>
              ) : null}
              <Link href={eventPath(event.slug)} prefetch={false} className="btn-secondary">
                {s.eventPage}
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <p className="text-fg-muted">{s.noNextEdition}</p>
      )}
    </section>
  );
}

/** FR-SER-1 / FR-SER-3: past editions, newest first. Story text is plain text (no markdown). */
export function SeriesStories({ editions, storageUrl }: { editions: SeriesEdition[]; storageUrl: string }) {
  return (
    <section className="series-stories" aria-labelledby="series-stories-heading">
      <h2 id="series-stories-heading" className="text-xl font-bold text-fg">
        {s.storySoFar}
      </h2>
      {editions.length === 0 ? (
        <p className="text-fg-muted">{s.noStories}</p>
      ) : (
        <ol className="series-timeline">
          {editions.map((edition) => (
            <li key={edition.id} className="series-story card">
              {edition.coverPath ? (
                // eslint-disable-next-line @next/next/no-img-element -- images.unoptimized (AGENTS.md Workers constraints)
                <img
                  className="series-story-cover"
                  src={`${storageUrl}/storage/v1/object/public/${edition.coverPath}`}
                  alt=""
                  width={1280}
                  height={720}
                  loading="lazy"
                />
              ) : null}
              <div className="series-story-body">
                <p className="series-story-year">{edition.year}</p>
                <h3 className="text-lg font-bold text-fg">{edition.title}</h3>
                {edition.heldOn ? (
                  <p className="text-sm text-fg-muted">
                    <time dateTime={edition.heldOn}>{formatSltDayHeading(edition.heldOn)}</time>
                  </p>
                ) : null}
                {edition.highlight ? <p className="series-story-highlight">{edition.highlight}</p> : null}
                {edition.story ? <p className="whitespace-pre-wrap text-fg-body">{edition.story}</p> : null}
                {edition.stats.length > 0 ? (
                  <dl className="series-stats">
                    {edition.stats.map((stat, i) => (
                      <div key={i}>
                        <dd>{stat.value}</dd>
                        <dt>{stat.label}</dt>
                      </div>
                    ))}
                  </dl>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {isSafeHttpsUrl(edition.photoAlbumUrl) ? (
                    <a href={edition.photoAlbumUrl} target="_blank" rel="noopener noreferrer nofollow ugc" className="page-link-chip">
                      {s.photos}
                    </a>
                  ) : null}
                  {isSafeHttpsUrl(edition.recapUrl) ? (
                    <a href={edition.recapUrl} target="_blank" rel="noopener noreferrer nofollow ugc" className="page-link-chip">
                      {s.recap}
                    </a>
                  ) : null}
                  {edition.eventSlug ? (
                    <Link href={eventPath(edition.eventSlug)} prefetch={false} className="page-link-chip">
                      {s.eventPage}
                    </Link>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
