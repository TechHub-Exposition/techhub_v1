import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { canonicalUrl } from "@/lib/canonical";
import { publicEnv } from "@/lib/env";
import { getPageUpcomingCards, listPageHostedEvents } from "@/modules/events";
import { FollowButton, getPageFollowerCount, getPublicPage, PageDetailView } from "@/modules/pages";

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

  return (
    <PageDetailView
      page={host}
      storageUrl={publicEnv().NEXT_PUBLIC_SUPABASE_URL}
      events={events}
      upcomingCards={upcomingCards}
      actions={<FollowButton pageId={host.id} initialCount={followerCount} />}
    />
  );
}
