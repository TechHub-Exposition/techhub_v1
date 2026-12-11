import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { canonicalUrl } from "@/lib/canonical";
import { messages } from "@/lib/messages/en";
import { VerifiedBadge } from "@/lib/verified-badge";
import { eventPath, formatEventDate, listPageHostedEvents } from "@/modules/events";
import { FollowButton, getPageFollowerCount, getPageVerificationStatus } from "@/modules/pages";

export const revalidate = 3600;
export function generateStaticParams() { return []; }

const getHost = cache((handle: string) => /^[a-z0-9_]{3,30}$/.test(handle)
  ? getPageVerificationStatus(handle) : null);
const labels = messages.hostEvents;

export async function generateMetadata({ params }: PageProps<"/p/[handle]">): Promise<Metadata> {
  const host = await getHost((await params).handle.toLowerCase());
  if (!host) return {};
  return { title: host.name, alternates: { canonical: canonicalUrl(`/p/${host.handle}`) } };
}

export default async function HostPage({ params }: PageProps<"/p/[handle]">) {
  const { handle } = await params;
  const host = await getHost(handle.toLowerCase());
  if (!host) notFound();
  if (handle !== host.handle) permanentRedirect(`/p/${host.handle}`);
  const [{ upcoming, past }, followerCount] = await Promise.all([
    listPageHostedEvents(host.id),
    getPageFollowerCount(host.id),
  ]);
  const groups = [
    { title: labels.upcoming, events: upcoming, empty: labels.emptyUpcoming },
    { title: labels.past, events: past, empty: labels.emptyPast },
  ];

  return (
    <div className="wrap discovery-results">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="flex flex-wrap items-center gap-2 text-3xl font-bold text-fg">
          {host.name} <VerifiedBadge verified={host.verified} />
        </h1>
        <FollowButton pageId={host.id} initialCount={followerCount} />
      </div>
      {groups.map(({ title, events, empty }) => (
        <section key={title} className="card">
          <h2 className="text-xl font-bold text-fg">{title}</h2>
          {events.length ? (
            <ul className="discovery-event-list">
              {events.map((event) => (
                <li key={event.slug}>
                  <Link href={eventPath(event.slug)} prefetch={false}>{event.title}</Link>
                  <time dateTime={event.starts_at}>{formatEventDate(event.starts_at)}</time>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-fg-muted">{empty}</p>}
        </section>
      ))}
    </div>
  );
}
