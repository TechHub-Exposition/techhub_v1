import { eventTitleTag, OG_SIZE, socialMetadata, truncateAtWord } from "@/lib/seo-meta";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { canonicalUrl } from "@/lib/canonical";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { EventEditLink, FollowButton, getPageFollowerCount, getSeriesLink } from "@/modules/pages";
import {
  BrowseLinks,
  EventBackLink,
  EventDetailView,
  getEventRouteStatus,
  getPublicEventBySlug,
  getSimilarEvents,
  ogImageForType,
} from "@/modules/events";

// ISR (P0 rule 7): strictly cookie-less so Cloudflare KV caches this route for 1 hour.
// Submitter/admin previews of pending/rejected events live on /me/events/[slug].
export const revalidate = 3600;

export async function generateStaticParams() {
  return [];
}

type PageProps = {
  params: Promise<{ slug: string }>;
};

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
  // FR-SEO-2: `{Title} · {date} · {City or Online} | Techhub`, description cut at a word boundary.
  const title = eventTitleTag(event);
  const description = truncateAtWord(event.summary);
  return {
    title: { absolute: title },
    description,
    // FR-SEO-7: absolute, self-referencing canonical on the production origin.
    alternates: { canonical: canonicalUrl(`/e/${event.slug}`) },
    ...socialMetadata({
      title,
      description,
      path: `/e/${event.slug}`,
      // FR-SEO-3: the cover when there is one, else the static image for the event type.
      image: event.coverPath ? `${publicEnv().NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${event.coverPath}` : ogImageForType(event.type),
      imageSize: event.coverPath ? undefined : OG_SIZE,
      imageAlt: `${event.title} · ${event.typeName}`,
      type: "article",
    }),
  };
}

export default async function EventDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const routeStatus = await getEventRouteStatus(slug);

  if (routeStatus !== "ok") {
    // 'gone' (410) is intercepted directly by src/middleware.ts at /e/[slug].
    notFound();
  }

  const event = await getPublicEventBySlug(slug);
  if (!event) {
    notFound();
  }

  const now = new Date().getTime();
  const ended = !event.cancelledAt && Date.parse(event.endsAt) <= now;
  const ongoing = !ended && !event.cancelledAt && Date.parse(event.startsAt) < now;
  // FR-SEO-10: gives a past event's page somewhere to go next.
  const similar = await getSimilarEvents(event);
  // FR-PAGE-9: follow the host page right from its event (count is public; follow state hydrates client-side).
  const hostAction = event.hostPageId ? (
    <FollowButton pageId={event.hostPageId} initialCount={await getPageFollowerCount(event.hostPageId)} />
  ) : null;
  // FR-SER-2: "Part of {series} · N editions" and superEvent JSON-LD when a series page hosts it.
  const series = event.hostPageId ? await getSeriesLink(event.hostPageId) : null;
  return (
    <>
      <div className="event-top">
        <EventBackLink />
        {/* FR-EVT-10: checked in the browser, the page stays cached. */}
        <EventEditLink slug={event.slug} hostPageId={event.hostPageId} />
      </div>
      <EventDetailView event={event} ended={ended} ongoing={ongoing} similar={similar} hostAction={hostAction} series={series} />
      {/* FR-SEO-13: footer links to every indexable hub, so any event is two clicks from them. */}
      <div className="mx-auto mt-8 max-w-3xl">
        <BrowseLinks />
      </div>
    </>
  );
}
