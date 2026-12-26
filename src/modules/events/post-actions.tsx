"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { messages } from "@/lib/messages/en";
import { getHostname } from "@/lib/safe-url";
import { safeNextPath } from "@/lib/safe-next";
import { useReaction, type ReactionKind } from "@/modules/engagement";
import { registrationWindow, type TimelineDate } from "./key-dates";
import { useNow } from "./use-now";

const m = messages.reactions;
const labels = messages.eventCard;
/** FR-DISC-2: a small count reads as "nobody is going", so posts show counts from here up. */
const MIN_SOCIAL_COUNT = 10;

function Star() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" /></svg>;
}

/**
 * The buttons of a home feed post. One is gold at a time: Going first, then Register once the person
 * is going, because registering is the step still left to do. Comment and Share come in as children.
 */
export function PostActions({
  eventId,
  href,
  registrationUrl,
  timeline,
  renderedAt,
  interestedCount,
  goingCount,
  children,
}: {
  eventId: string;
  href: string;
  registrationUrl: string | null;
  timeline: TimelineDate[];
  renderedAt: number;
  interestedCount: number;
  goingCount: number;
  children: ReactNode;
}) {
  const { loggedIn, mine, counts, pending, toggle, signIn, error } = useReaction(eventId, interestedCount, goingCount);
  const now = useNow(renderedAt);
  const domain = registrationUrl && registrationWindow(timeline, now).state === "open" ? getHostname(registrationUrl) : null;
  const going = mine === "going";
  const showCounts = counts.going + counts.interested >= MIN_SOCIAL_COUNT;

  function reaction(kind: ReactionKind, className: string, body: ReactNode) {
    if (loggedIn === false) {
      const next = safeNextPath(window.location.pathname + window.location.search);
      return <Link href={`/login?next=${encodeURIComponent(next)}`} prefetch={false} className={className} onClick={(event) => { event.preventDefault(); signIn(kind); }}>{body}</Link>;
    }
    return <button type="button" className={className} aria-pressed={mine === kind} disabled={loggedIn === undefined || pending} onClick={() => toggle(kind)}>{body}</button>;
  }

  return (
    <div className="post-actions">
      {showCounts && (
        <p className="post-counts">
          {[counts.going > 0 && labels.goingCount(counts.going), counts.interested > 0 && labels.interestedCount(counts.interested)].filter(Boolean).join(" · ")}
        </p>
      )}
      <div className="post-buttons">
        {reaction("going", going ? "post-btn post-btn-on" : "post-btn post-btn-gold", going
          ? <><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 4.5 4.5L19 7" /></svg>{labels.goingOn}</>
          : m.going)}
        {registrationUrl && domain ? (
          <a href={registrationUrl} target="_blank" rel="noopener noreferrer nofollow ugc" className={going ? "post-btn post-btn-gold" : "post-btn post-btn-line"} aria-label={messages.eventDetail.registerLabel(domain)} title={domain}>
            {labels.register}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9" /></svg>
          </a>
        ) : (
          <Link href={href} prefetch={false} className="post-btn post-btn-line">{labels.viewEvent}</Link>
        )}
      </div>
      <div className="post-quiet">
        {reaction("interested", "social-card-action", <><Star /><span>{m.interested}</span></>)}
        {children}
      </div>
      {going && domain && registrationUrl && (
        <p role="status" className="post-note">
          {labels.goingNote} <a href={registrationUrl} target="_blank" rel="noopener noreferrer nofollow ugc">{domain}</a>.
        </p>
      )}
      {error && <p role="alert" className="post-note text-danger">{error}</p>}
    </div>
  );
}
