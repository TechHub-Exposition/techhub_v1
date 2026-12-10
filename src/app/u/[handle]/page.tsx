import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { VerifiedBadge } from "@/lib/verified-badge";
import { eventPath, formatEventDate, listHostedEvents, type HostedEvent } from "@/modules/events";
import { Avatar, formatJoinedMonth, getPublicProfile, normalizeHandle } from "@/modules/identity";
import { SubmitBackground } from "../../submit/submit-background";
import "../../submit/submit-background.css";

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
    <>
    <SubmitBackground />
    <div className="submit-page submit-content flex flex-col gap-8">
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
          {profile.role && (
            // FR-PRO-8: self-declared role is plain text, never a badge.
            <p className="text-sm text-fg-soft" data-testid="profile-role">
              {messages.profile.roleLabel[profile.role]}
              {profile.organisation && ` · ${profile.organisation}`}
            </p>
          )}
          {!profile.role && profile.organisation && (
            <p className="text-sm text-fg-soft" data-testid="profile-organisation">
              {profile.organisation}
            </p>
          )}
          {events.total > 0 && (
            // Earned badge (FR-PRO-8): gold outline, distinct from the role text and the verified tick.
            <span className="chip-active self-start" data-testid="hosted-badge">
              {messages.profile.hostedBadge(events.total)}
            </span>
          )}
        </div>
      </section>

      {(profile.bio || profile.links.length > 0 || profile.institution) && (
        <section className="card flex flex-col gap-3" data-testid="profile-about">
          {/* Plain text: React escapes it; no markdown or HTML in bios (SEC-8). */}
          {profile.bio && <p className="whitespace-pre-line text-fg">{profile.bio}</p>}
          {profile.institution && (
            <p className="text-sm text-fg-muted" data-testid="profile-institution">
              {messages.profile.institution}: {profile.institution.name}
            </p>
          )}
          {profile.links.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {profile.links.map((l) => (
                <li key={l.kind}>
                  {/* FR-PRO-5: user-supplied links are nofollow ugc. */}
                  <a href={l.url} rel="nofollow ugc noopener" target="_blank" className="chip hover:text-fg">
                    {messages.profile.links[l.kind]}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {profile.going && profile.going.length > 0 && (
        <EventList
          title={messages.profile.going}
          events={profile.going}
          testId="profile-going"
        />
      )}

      {events.total === 0 ? (
        <p className="text-fg-muted">{messages.profile.noEvents}</p>
      ) : (
        <>
          <EventList title={messages.profile.upcoming} events={events.upcoming} testId="profile-upcoming" />
          <EventList title={messages.profile.past} events={events.past} testId="profile-past" />
        </>
      )}

      {profile.recentComments.length > 0 && (
        <section className="flex flex-col gap-3" data-testid="profile-comments">
          <h2 className="text-xl font-bold text-fg">{messages.profile.comments}</h2>
          <ul className="flex flex-col gap-2">
            {profile.recentComments.map((c) => (
              <li key={c.id} className="card flex flex-col gap-1 !p-5">
                <p className="line-clamp-3 whitespace-pre-line text-fg">{c.body}</p>
                <p className="meta-mono">
                  {formatEventDate(c.createdAt)} {messages.profile.commentOn}{" "}
                  <Link href={eventPath(c.eventSlug)} prefetch={false} className="text-gold-200 hover:underline">
                    {c.eventTitle}
                  </Link>
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
    </>
  );
}

function EventList({
  title,
  events,
  testId,
}: {
  title: string;
  events: Pick<HostedEvent, "slug" | "title" | "startsAt" | "city" | "mode">[];
  testId: string;
}) {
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
