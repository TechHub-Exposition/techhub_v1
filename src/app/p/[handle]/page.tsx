import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { canonicalUrl } from "@/lib/canonical";
import { publicEnv } from "@/lib/env";
import { getPageUpcomingCards, getPublicEventBySlug, listPageHostedEvents } from "@/modules/events";
import { FollowButton, getPageFollowerCount, PageSubmitEventLink, getPublicPage, listSeriesEditions, PageDetailView } from "@/modules/pages";

export const revalidate = 3600;
export function generateStaticParams() { return []; }

const getHost = cache((handle: string) => /^[a-z0-9_]{3,30}$/.test(handle)
  ? getPublicPage(handle) : null);

export async function generateMetadata({ params }: PageProps<"/p/[handle]">): Promise<Metadata> {
  const host = await getHost((await params).handle.toLowerCase());
  if (!host) return {};
  return { title: host.name, alternates: { canonical: canonicalUrl(`/p/${host.handle}`) } };
}

// FR-PAGE-1 (#31). Cookie-less client (getPublicPage): safe for ISR, approved pages only.
export default async function HostPage({ params }: PageProps<"/p/[handle]">) {
  const { handle } = await params;
  const host = await getHost(handle.toLowerCase());
  if (!host) notFound();
  if (handle !== host.handle) permanentRedirect(`/p/${host.handle}`);
  const [events, upcomingCards, followerCount] = await Promise.all([
    listPageHostedEvents(host.id),
    getPageUpcomingCards(host.id),
    getPageFollowerCount(host.id),
  ]);
  // FR-SER-1: a series page shows its past-edition stories and the next edition's core facts.
  const series = host.type === "event_series"
    ? {
        editions: await listSeriesEditions(host.id),
        nextEvent: upcomingCards[0] ? await getPublicEventBySlug(upcomingCards[0].slug) : null,
      }
    : undefined;

  return (
    <PageDetailView
      page={host}
      storageUrl={publicEnv().NEXT_PUBLIC_SUPABASE_URL}
      events={events}
      upcomingCards={upcomingCards}
      actions={
        <div className="flex flex-wrap items-center gap-3">
          <FollowButton pageId={host.id} initialCount={followerCount} />
          {/* FR-PAGE-3, FR-ORG-3: only for the people who run the page; checked in the browser, the page stays cached. */}
          <PageSubmitEventLink pageId={host.id} handle={host.handle} />
        </div>
      }
      series={series}
    />
  );
}
