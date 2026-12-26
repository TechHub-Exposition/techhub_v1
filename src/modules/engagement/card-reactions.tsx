"use client";
import Link from "next/link";
import { useReaction } from "./use-reaction";
import { safeNextPath } from "@/lib/safe-next";
import { messages } from "@/lib/messages/en";
import { REACTION_KINDS, type ReactionKind } from "./reactions";

const m = messages.reactions;

function ReactionIcon({ kind }: { kind: ReactionKind }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{kind === "interested" ? <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" /> : <path d="m5 12 4.5 4.5L19 7" />}</svg>;
}

/** FR-RX-1, FR-RX-2 on a feed card: Interested / Going with counts (UI spec §4 action bar). */
export function CardReactions({ registrationHref, eventId, interestedCount, goingCount }: { registrationHref?: string; eventId: string; interestedCount: number; goingCount: number }) {
  const { loggedIn, mine, counts, pending, toggle, signIn, error } = useReaction(eventId, interestedCount, goingCount);
  return (
    <>
      {REACTION_KINDS.map((kind) => {
        const label = counts[kind] > 0 ? `${m[kind]} (${counts[kind]})` : m[kind];
        const body = <><ReactionIcon kind={kind} /><span>{m[kind]}</span>{counts[kind] > 0 && <span className="social-card-count">{counts[kind]}</span>}</>;
        if (loggedIn === false) {
          const next = safeNextPath(window.location.pathname + window.location.search);
          return <Link key={kind} href={`/login?next=${encodeURIComponent(next)}`} prefetch={false} className="social-card-action" aria-label={label} onClick={(event) => { event.preventDefault(); signIn(kind); }}>{body}</Link>;
        }
        return (
          <button key={kind} type="button" className="social-card-action" aria-label={label} aria-pressed={mine === kind} disabled={loggedIn === undefined || pending} onClick={() => toggle(kind)}>
            {body}
          </button>
        );
      })}
      {mine === "going" && registrationHref && (
        <p role="status" className="social-card-reminder">
          {m.goingReminder} <Link href={registrationHref} prefetch={false} className="text-gold-200 underline">{m.registrationLink}</Link>
        </p>
      )}
      {error && <span role="alert" className="text-xs text-danger">{error}</span>}
    </>
  );
}
