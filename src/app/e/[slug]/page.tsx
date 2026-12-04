import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { publicEnv } from "@/lib/env";
import { formatEventDateTimeSlt } from "@/lib/format-slt";
import { buildEventJsonLd, serializeJsonLd } from "@/lib/json-ld";
import { messages } from "@/lib/messages/en";
import { SafeMarkdown } from "@/lib/safe-markdown";
import { buildMapUrl, getHostname, isSafeHttpsUrl } from "@/lib/safe-url";
import { VerifiedBadge } from "@/lib/verified-badge";
import {
  getEventRouteStatus,
  getPublicEventBySlug,
  getRestrictedEventBySlug,
  type EventDetail,
} from "@/modules/events";

export const revalidate = 3600;

type PageProps = {
  params: Promise<{ slug: string }>;
};

async function resolveEvent(slug: string): Promise<{
  status: "ok" | "gone" | "restricted" | "not_found";
  event: EventDetail | null;
}> {
  const routeStatus = await getEventRouteStatus(slug);
  if (routeStatus === "gone") {
    return { status: "gone", event: null };
  }
  if (routeStatus === "ok") {
    const event = await getPublicEventBySlug(slug);
    return event ? { status: "ok", event } : { status: "not_found", event: null };
  }

  const restricted = await getRestrictedEventBySlug(slug);
  if (restricted) {
    return { status: "restricted", event: restricted };
  }
  return { status: "not_found", event: null };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const routeStatus = await getEventRouteStatus(slug);
  if (routeStatus !== "ok") {
    return { title: messages.brand.name };
  }
  const event = await getPublicEventBySlug(slug);
  if (!event) {
    return { title: messages.brand.name };
  }
  return {
    title: `${event.title} | ${messages.brand.name}`,
    description: event.summary,
    openGraph: {
      title: event.title,
      description: event.summary,
      type: "article",
    },
  };
}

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
        className={
          className ??
          "inline-flex items-center justify-center rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-300"
        }
      >
        {messages.eventDetail.registerOn} {domain}
      </a>
    );
  }

  return (
    <span className="inline-flex items-center rounded-lg border border-white/15 px-4 py-2 text-sm text-fg-muted">
      {messages.eventDetail.freeNoRegistration}
    </span>
  );
}

export default async function EventDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const resolved = await resolveEvent(slug);

  if (resolved.status === "gone") {
    redirect(`/e/${encodeURIComponent(slug)}/gone`);
  }
  if (resolved.status === "not_found" || !resolved.event) {
    notFound();
  }

  const event = resolved.event;
  const mapUrl =
    event.mode === "online" ? null : buildMapUrl(event.venueName, event.address, event.city);
  const jsonLd = buildEventJsonLd({
    slug: event.slug,
    title: event.title,
    summary: event.summary,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    mode: event.mode,
    venueName: event.venueName,
    address: event.address,
    city: event.city,
    priceLkr: event.priceLkr,
    cancelledAt: event.cancelledAt,
    registrationUrl: event.registrationUrl,
    hostName: event.hostName,
    siteUrl: publicEnv().NEXT_PUBLIC_SITE_URL,
  });

  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-6 pb-24 md:pb-8">
      {/* SEC-8 / FR-EVT-6: JSON-LD with < escaped and EventCancelled when cancelled */}
      <script type="application/ld+json">{serializeJsonLd(jsonLd)}</script>

      {/* FR-SEO-12: Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
        <Link href="/" className="hover:text-fg">
          {messages.eventDetail.breadcrumbHome}
        </Link>
        <span aria-hidden="true">/</span>
        <span className="capitalize">{event.type}</span>
        <span aria-hidden="true">/</span>
        <span className="truncate text-fg">{event.title}</span>
      </nav>

      {/* FR-EVT-4 / FR-EVT-6: Status banners */}
      {event.status === "pending" ? (
        <div
          role="status"
          className="rounded-lg border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"
        >
          {messages.eventDetail.pendingBanner}
        </div>
      ) : null}
      {event.status === "rejected" ? (
        <div
          role="status"
          className="rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
        >
          {messages.eventDetail.rejectedBanner}
        </div>
      ) : null}
      {event.cancelledAt ? (
        <div
          role="status"
          className="rounded-lg border border-red-400/50 bg-red-500/15 px-4 py-3 text-sm font-medium text-red-200"
        >
          {messages.eventDetail.cancelledBanner}
        </div>
      ) : null}

      {/* Header: type, subtype, topics, title, summary, host */}
      <header className="card flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-amber-400/15 px-2.5 py-0.5 font-medium capitalize text-amber-300">
            {event.type}
          </span>
          {event.subtype ? (
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 capitalize text-fg-muted">
              {event.subtype}
            </span>
          ) : null}
          {event.topics.map((topic) => (
            <span key={topic} className="rounded-full border border-white/15 px-2.5 py-0.5 text-fg-muted">
              {topic}
            </span>
          ))}
        </div>

        <h1 className="text-3xl font-bold text-fg sm:text-4xl">{event.title}</h1>
        <p className="text-base text-fg-muted">{event.summary}</p>

        {event.hostName ? (
          <div className="flex flex-wrap items-center gap-2 text-sm text-fg">
            <span className="text-fg-muted">{messages.eventDetail.hostedBy}</span>
            <span className="font-medium">{event.hostName}</span>
            <VerifiedBadge verified={event.hostVerified} />
          </div>
        ) : null}

        <div className="hidden pt-2 md:block">
          <RegistrationButton
            registrationMode={event.registrationMode}
            registrationUrl={event.registrationUrl}
          />
        </div>
      </header>

      {/* Core metadata grid (FR-EVT-1) */}
      <section className="card grid gap-4 sm:grid-cols-2">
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
                className="mt-1 inline-block text-sm text-amber-300 underline"
              >
                {messages.eventDetail.joinOnline}
              </a>
            ) : (
              <p className="mt-1 text-sm text-fg-muted">{messages.eventDetail.onlineLinkPending}</p>
            )
          ) : (
            <div className="mt-1 text-sm text-fg">
              <p>{[event.venueName, event.address, event.city].filter(Boolean).join(", ")}</p>
              {mapUrl ? (
                <a
                  href={mapUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow ugc"
                  className="mt-1 inline-block text-xs text-amber-300 underline"
                >
                  {messages.eventDetail.viewMap}
                </a>
              ) : null}
            </div>
          )}
        </div>

        <div>
          <p className="text-xs uppercase tracking-wide text-fg-muted">
            {messages.eventDetail.priceLabel}
          </p>
          <p className="mt-1 text-sm text-fg">
            {event.priceLkr && event.priceLkr > 0
              ? `LKR ${event.priceLkr.toLocaleString("en-LK")}`
              : messages.eventDetail.freePrice}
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
            <span key={tag} className="rounded-md bg-white/5 px-2.5 py-1 text-xs text-fg-muted">
              #{tag}
            </span>
          ))}
        </div>
      ) : null}

      {/* FR-EVT-5: Sticky mobile bottom bar at 360px width */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-zinc-950/95 p-3 backdrop-blur md:hidden">
        <div className="mx-auto flex max-w-3xl items-center justify-center">
          <RegistrationButton
            registrationMode={event.registrationMode}
            registrationUrl={event.registrationUrl}
            className="inline-flex w-full items-center justify-center rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-300"
          />
        </div>
      </div>
    </article>
  );
}
