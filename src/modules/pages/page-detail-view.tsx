import Link from "next/link";
import { Avatar } from "@/lib/avatar";
import { messages } from "@/lib/messages/en";
import { getHostname, isSafeHttpsUrl } from "@/lib/safe-url";
import { VerifiedBadge } from "@/lib/verified-badge";
import { EventCardView, eventPath, formatEventDate, type EventCard, type listPageHostedEvents } from "@/modules/events";
import type { PageDetail } from "./queries";
import { PAGE_LINK_KEYS } from "./schemas";

type PageHostedEvents = Awaited<ReturnType<typeof listPageHostedEvents>>;

const d = messages.pageDetail;
const TYPE_LABEL: Record<PageDetail["type"], string> = {
  university_club: messages.pageCreate.typeUniversityClub,
  company: messages.pageCreate.typeCompany,
  community: messages.pageCreate.typeCommunity,
  event_series: messages.pageCreate.typeEventSeries,
};

export function PageDetailView({
  page,
  storageUrl,
  events,
  upcomingCards,
  actions,
}: {
  page: PageDetail;
  storageUrl: string;
  events: PageHostedEvents;
  /** Upcoming events as social cards (public page); the owner preview falls back to the list. */
  upcomingCards?: EventCard[];
  /** FR-PAGE-9: the public /p/[handle] passes the Follow button; the owner preview doesn't. */
  actions?: React.ReactNode;
}) {
  const labels = messages.hostEvents;
  const storagePublicUrl = (path: string) => `${storageUrl}/storage/v1/object/public/${path}`;
  const groups = [
    { title: labels.upcoming, events: events.upcoming, empty: labels.emptyUpcoming },
    { title: labels.past, events: events.past, empty: labels.emptyPast },
  ];
  const links = PAGE_LINK_KEYS.map((key) => page.links?.[key]).filter(
    (url): url is string => isSafeHttpsUrl(url),
  );

  return (
    <div className="wrap discovery-results flex flex-col gap-6">
      {page.status === "pending" ? (
        <div role="status" className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
          {d.pendingBanner}
        </div>
      ) : null}
      {page.status === "rejected" ? (
        <div role="status" className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
          {d.rejectedBanner}
        </div>
      ) : null}

      {/* FR-PAGE-1: banner, logo, name and Follow, like a social profile header. */}
      <header className="page-hero">
        <div className="page-hero-banner">
          {page.banner_path ? (
            // eslint-disable-next-line @next/next/no-img-element -- images.unoptimized (AGENTS.md Workers constraints)
            <img src={storagePublicUrl(page.banner_path)} alt="" width={1200} height={300} />
          ) : null}
        </div>
        <div className="page-hero-body">
          <Avatar src={page.logo_path ? storagePublicUrl(page.logo_path) : null} name={page.name} size={96} className="page-hero-logo" />
          <div className="page-hero-text">
            <h1 className="flex flex-wrap items-center gap-2 text-3xl font-bold text-fg">
              {page.name} <VerifiedBadge verified={page.verified} />
            </h1>
            <p className="text-sm text-fg-muted">
              {["@" + page.handle, TYPE_LABEL[page.type], page.city_row?.name, page.institution?.name].filter(Boolean).join(" · ")}
            </p>
          </div>
          {actions ? <div className="page-hero-actions">{actions}</div> : null}
        </div>
      </header>

      <section className="card flex flex-col gap-3">
        <h2 className="text-lg font-bold text-fg">{d.about}</h2>
        <p className="whitespace-pre-wrap text-fg">{page.description}</p>
        {page.contact_email ? (
          <p className="text-sm text-fg-muted">
            {d.contact}: <a href={`mailto:${page.contact_email}`}>{page.contact_email}</a>
          </p>
        ) : null}
        {links.length > 0 ? (
          <div className="flex flex-wrap gap-3">
            {links.map((url) => (
              <a key={url} href={url} rel="noopener noreferrer nofollow ugc" className="page-link-chip">
                {getHostname(url)}
              </a>
            ))}
          </div>
        ) : null}
      </section>

      {upcomingCards ? (
        <section className="page-upcoming" aria-labelledby="page-upcoming-heading">
          <h2 id="page-upcoming-heading" className="text-xl font-bold text-fg">{labels.upcoming}</h2>
          {upcomingCards.length ? (
            <div className="page-card-grid">
              {upcomingCards.map((event) => <EventCardView key={event.slug} event={event} urls={{ storageUrl }} />)}
            </div>
          ) : (
            <p className="mt-2 text-fg-muted">{labels.emptyUpcoming}</p>
          )}
        </section>
      ) : null}

      {(upcomingCards ? groups.slice(1) : groups).map(({ title, events: list, empty }) => (
        <section key={title} className="card">
          <h2 className="text-xl font-bold text-fg">{title}</h2>
          {list.length ? (
            <ul className="discovery-event-list">
              {list.map((event) => (
                <li key={event.slug}>
                  <Link href={eventPath(event.slug)} prefetch={false}>
                    {event.title}
                  </Link>
                  <time dateTime={event.starts_at}>{formatEventDate(event.starts_at)}</time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-fg-muted">{empty}</p>
          )}
        </section>
      ))}
    </div>
  );
}
