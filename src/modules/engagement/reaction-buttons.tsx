"use client";
import Link from "next/link";
import { startTransition, useEffect, useState } from "react";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { safeNextPath } from "@/lib/safe-next";
import { messages } from "@/lib/messages/en";
import { clearReactionAction, getMyReactionAction, setReactionAction } from "./actions";
import { REACTION_KINDS, type ReactionKind } from "./reactions";

const m = messages.reactions;

function ReactionIcon({ kind }: { kind: ReactionKind }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{kind === "interested" ? <path d="M20.8 4.9a5.5 5.5 0 0 0-7.8 0L12 6l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.3a5.5 5.5 0 0 0 0-7.8Z" /> : <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4M16 3v4M3 10h18m-11 6 2 2 4-4" /></>}</svg>;
}

/**
 * FR-RX-1, FR-RX-2: set/switch/clear the caller's Interested or Going reaction, and show public
 * counts (via props, from event_reaction_counts - never the reactions table itself, FR-RX-3).
 *
 * Checks the session itself rather than importing identity's shared AuthProvider context: see the
 * comment in ./report-button.tsx for why a "use client" file outside identity can't use its
 * barrel. A plain /login?next= redirect covers the logged-out case instead of the shared sheet or
 * identity's pending-action replay mechanism.
 */
export function ReactionButtons({
  eventId,
  interestedCount,
  goingCount,
  variant = "default",
}: {
  eventId: string;
  interestedCount: number;
  goingCount: number;
  variant?: "default" | "icons";
}) {
  const [loggedIn, setLoggedIn] = useState<boolean | undefined>(undefined);
  const [mine, setMine] = useState<ReactionKind | null>(null);
  const [counts, setCounts] = useState({ interested: interestedCount, going: goingCount });
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    createBrowserSupabase()
      .auth.getClaims()
      .then(({ data }) => {
        if (cancelled) return;
        const isLoggedIn = !!data?.claims?.sub;
        setLoggedIn(isLoggedIn);
        if (isLoggedIn) {
          getMyReactionAction({ eventId }).then((result) => {
            if (!cancelled && result.ok) setMine(result.kind);
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  if (loggedIn === undefined) return null;

  if (!loggedIn) {
    const target = safeNextPath(window.location.pathname + window.location.search);
    return (
      <div className="flex flex-wrap gap-3 text-xs text-fg-muted">
        {REACTION_KINDS.map((kind) => (
          // TODO(FR-AUTH-4): once the identity-barrel split lets a client component outside
          // identity use its pending-action replay, send a logged-out click through the shared
          // login sheet (with the reaction replayed after sign-in) instead of this redirect.
          <Link key={kind} href={`/login?next=${encodeURIComponent(target)}`} className={variant === "icons" ? "event-reaction-icon" : "nav-link underline"} aria-label={`${m[kind]} (${counts[kind]})`} title={m[kind]}>
            {variant === "icons" ? <><ReactionIcon kind={kind} /><span>{counts[kind]}</span></> : <>{m[kind]} ({counts[kind]})</>}
          </Link>
        ))}
      </div>
    );
  }

  function toggle(kind: ReactionKind) {
    setPending(true);
    const wasMine = mine;
    startTransition(async () => {
      const result =
        wasMine === kind ? await clearReactionAction({ eventId }) : await setReactionAction({ eventId, kind });
      setPending(false);
      if (!result.ok) return;
      setCounts((prev) => {
        const next = { ...prev };
        if (wasMine) next[wasMine] = Math.max(0, next[wasMine] - 1);
        if (wasMine !== kind) next[kind] = next[kind] + 1;
        return next;
      });
      setMine(wasMine === kind ? null : kind);
    });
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
          aria-label={`${m[kind]} (${counts[kind]})`}
          title={m[kind]}
          className={variant === "icons" ? "event-reaction-icon" : mine === kind ? "btn-solid text-sm" : "btn-secondary text-sm"}
        >
          {variant === "icons" ? <><ReactionIcon kind={kind} /><span>{counts[kind]}</span></> : <>{m[kind]} ({counts[kind]})</>}
        </button>
      ))}
    </div>
  );
}
