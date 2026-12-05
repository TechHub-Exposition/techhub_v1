import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { VerifiedBadge } from "@/lib/verified-badge";
import { eventPath, formatEventDate, listHostedEvents, type HostedEvent } from "@/modules/events";
import { Avatar, formatJoinedMonth, getPublicProfile, normalizeHandle } from "@/modules/identity";

// FR-PRO-1: public, server-rendered, ISR-cached. Never reads cookies or the session (SEC-14); the
// header's logged-in state hydrates on the client. Approvals reach the page within the hour
// (KV write budget: keep revalidate >= 3600).
export const revalidate = 3600;

// No paths at build time; each profile renders on first request and is then cached. Without this
// the route is fully dynamic (verified on /e/[slug]).
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps<"/u/[handle]">): Promise<Metadata> {
  const { handle } = await params;
  const profile = await getPublicProfile(handle);
  // FR-SEO-17: user profiles are thin and personal, never indexed.
  const robots = { index: false, follow: true };
  if (!profile) return { robots };
  return { title: `${profile.displayName} (@${profile.handle})`, robots };
}

export default async function ProfilePage({ params }: PageProps<"/u/[handle]">) {
  const { handle: raw } = await params;
  const handle = normalizeHandle(raw);
  if (!handle) notFound();
  // Handles are unique case-insensitively (FR-PRO-2): one URL, one cache entry.
  if (handle !== raw) permanentRedirect(`/u/${handle}`);

  const profile = await getPublicProfile(handle);
  if (!profile) notFound();
  const events = await listHostedEvents(profile.id);

  return (
    <div className="flex flex-col gap-8">
      <section className="card flex flex-col items-start gap-5 sm:flex-row sm:items-center">
        <Avatar src={profile.avatarUrl} name={profile.displayName} size={96} />
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="flex items-center gap-2 text-3xl font-bold text-fg" data-testid="profile-name">
            <span className="truncate">{profile.displayName}</span>
            <VerifiedBadge verified={profile.verified} />
          </h1>
          <p className="text-fg-muted" data-testid="profile-handle">
            @{profile.handle}
          </p>
          <p className="meta-mono" data-testid="profile-joined">
            {messages.profile.joined} {formatJoinedMonth(profile.joinedAt)}
          </p>
          {events.total > 0 && (
            // Earned badge (FR-PRO-8): gold outline, distinct from the role text and the verified tick.
            <span className="chip-active self-start" data-testid="hosted-badge">
              {messages.profile.hostedBadge(events.total)}
            </span>
          )}
        </div>
      </section>

      {events.total === 0 ? (
        <p className="text-fg-muted">{messages.profile.noEvents}</p>
      ) : (
        <>
          <EventList title={messages.profile.upcoming} events={events.upcoming} testId="profile-upcoming" />
          <EventList title={messages.profile.past} events={events.past} testId="profile-past" />
        </>
      )}
    </div>
  );
}

function EventList({ title, events, testId }: { title: string; events: HostedEvent[]; testId: string }) {
  if (events.length === 0) return null;
  return (
    <section className="flex flex-col gap-3" data-testid={testId}>
      <h2 className="text-xl font-bold text-fg">{title}</h2>
      <ul className="flex flex-col gap-2">
        {events.map((e) => (
          <li key={e.slug}>
            <Link href={eventPath(e.slug)} prefetch={false} className="card-interactive flex flex-col gap-1 !p-5">
              <span className="font-medium text-fg">{e.title}</span>
              <span className="meta-mono">
                {[formatEventDate(e.startsAt), e.mode === "online" ? messages.profile.online : e.city]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
