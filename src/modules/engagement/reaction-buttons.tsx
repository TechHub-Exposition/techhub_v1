"use client";
import Link from "next/link";
import { useReaction } from "./use-reaction";
import { safeNextPath } from "@/lib/safe-next";
import { messages } from "@/lib/messages/en";
import { REACTION_KINDS, type ReactionKind } from "./reactions";

const m = messages.reactions;

function ReactionIcon({ kind }: { kind: ReactionKind }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{kind === "interested" ? <path d="M20.8 4.9a5.5 5.5 0 0 0-7.8 0L12 6l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.3a5.5 5.5 0 0 0 0-7.8Z" /> : <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4M16 3v4M3 10h18m-11 6 2 2 4-4" /></>}</svg>;
}

/**
 * FR-RX-1, FR-RX-2: set/switch/clear the caller's Interested or Going reaction, and show public
 * counts (via props, from event_reaction_counts - never the reactions table itself, FR-RX-3).
 */
export function ReactionButtons({
  eventId,
  interestedCount,
  goingCount,
  externalRegistration = false,
  variant = "default",
}: {
  eventId: string;
  interestedCount: number;
  goingCount: number;
  externalRegistration?: boolean;
  variant?: "default" | "icons";
}) {
  const { loggedIn, mine, counts, pending, toggle, signIn, error } = useReaction(eventId, interestedCount, goingCount);
  if (loggedIn === undefined) return null;
  // A zero count reads as "nobody wants this": show the number once there is one.
  const label = (kind: ReactionKind) => (counts[kind] > 0 ? `${m[kind]} (${counts[kind]})` : m[kind]);

  if (!loggedIn) {
    const target = safeNextPath(window.location.pathname + window.location.search);
    return (
      <div className="flex flex-wrap gap-3">
        {REACTION_KINDS.map((kind) => (
          <Link key={kind} onClick={(event) => { event.preventDefault(); signIn(kind); }} href={`/login?next=${encodeURIComponent(target)}`} className={variant === "icons" ? "event-reaction-icon" : "btn-secondary text-sm"} aria-label={label(kind)} title={m[kind]}>
            {variant === "icons" ? <><ReactionIcon kind={kind} />{counts[kind] > 0 && <span>{counts[kind]}</span>}</> : label(kind)}
          </Link>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-3">
      {REACTION_KINDS.map((kind) => (
        <button
          key={kind}
          type="button"
          onClick={() => toggle(kind)}
          disabled={pending}
          aria-pressed={mine === kind}
          aria-label={label(kind)}
          title={m[kind]}
          className={variant === "icons" ? "event-reaction-icon" : mine === kind ? "btn-solid text-sm" : "btn-secondary text-sm"}
        >
          {variant === "icons" ? <><ReactionIcon kind={kind} />{counts[kind] > 0 && <span>{counts[kind]}</span>}</> : label(kind)}
        </button>
      ))}
      {mine && (
        <p role="status" className="basis-full text-sm text-fg-muted">
          {mine === "going" && externalRegistration ? m.goingReminder : m.savedNotice}{" "}
          <Link href="/me/saved" prefetch={false} className="text-gold-200 underline">{m.viewSaved}</Link>
        </p>
      )}
      {error && <span role="alert" className="text-sm text-danger">{error}</span>}
    </div>
  );
}
