"use client";
import Link from "next/link";
import { startTransition, useEffect, useState } from "react";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { safeNextPath } from "@/lib/safe-next";
import { messages } from "@/lib/messages/en";
import { clearReactionAction, getMyReactionsAction, setReactionAction } from "./actions";
import { REACTION_KINDS, type ReactionKind } from "./reactions";

const m = messages.reactions;

/*
 * A feed page shows many cards. Instead of one session check and one Server Action per card (each
 * a Worker request), cards register their event id here; one getClaims() and one batched
 * getMyReactionsAction() serve every card mounted in the same tick.
 */
let sessionPromise: Promise<boolean> | null = null;
function isLoggedIn() {
  sessionPromise ??= createBrowserSupabase().auth.getClaims().then(({ data }) => !!data?.claims?.sub).catch(() => false);
  return sessionPromise;
}

type Waiter = (kind: ReactionKind | null) => void;
let queued = new Map<string, Waiter[]>();
let flushScheduled = false;
function myReaction(eventId: string): Promise<ReactionKind | null> {
  return new Promise((resolve) => {
    queued.set(eventId, [...(queued.get(eventId) ?? []), resolve]);
    if (flushScheduled) return;
    flushScheduled = true;
    queueMicrotask(async () => {
      const batch = queued;
      queued = new Map();
      flushScheduled = false;
      const ids = [...batch.keys()];
      const kinds: Record<string, ReactionKind> = {};
      for (let i = 0; i < ids.length; i += 100) {
        const result = await getMyReactionsAction({ eventIds: ids.slice(i, i + 100) });
        if (result.ok) Object.assign(kinds, result.kinds);
      }
      for (const [id, waiters] of batch) waiters.forEach((done) => done(kinds[id] ?? null));
    });
  });
}

function ReactionIcon({ kind }: { kind: ReactionKind }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{kind === "interested" ? <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" /> : <path d="m5 12 4.5 4.5L19 7" />}</svg>;
}

/** FR-RX-1, FR-RX-2 on a feed card: Interested / Going with counts (UI spec §4 action bar). */
export function CardReactions({ eventId, interestedCount, goingCount }: { eventId: string; interestedCount: number; goingCount: number }) {
  const [loggedIn, setLoggedIn] = useState<boolean | undefined>(undefined);
  const [mine, setMine] = useState<ReactionKind | null>(null);
  const [counts, setCounts] = useState({ interested: interestedCount, going: goingCount });
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    isLoggedIn().then((yes) => {
      if (cancelled) return;
      setLoggedIn(yes);
      if (yes) myReaction(eventId).then((kind) => { if (!cancelled) setMine(kind); });
    });
    return () => { cancelled = true; };
  }, [eventId]);

  function toggle(kind: ReactionKind) {
    setPending(true);
    const wasMine = mine;
    startTransition(async () => {
      const result = wasMine === kind ? await clearReactionAction({ eventId }) : await setReactionAction({ eventId, kind });
      setPending(false);
      if (!result.ok) return;
      setCounts((prev) => {
        const next = { ...prev };
        if (wasMine) next[wasMine] = Math.max(0, next[wasMine] - 1);
        if (wasMine !== kind) next[kind] += 1;
        return next;
      });
      setMine(wasMine === kind ? null : kind);
    });
  }

  return (
    <>
      {REACTION_KINDS.map((kind) => {
        const label = `${m[kind]} (${counts[kind]})`;
        const body = <><ReactionIcon kind={kind} /><span>{m[kind]}</span>{counts[kind] > 0 && <span className="social-card-count">{counts[kind]}</span>}</>;
        if (loggedIn === false) {
          const next = safeNextPath(window.location.pathname + window.location.search);
          return <Link key={kind} href={`/login?next=${encodeURIComponent(next)}`} prefetch={false} className="social-card-action" aria-label={label}>{body}</Link>;
        }
        return (
          <button key={kind} type="button" className="social-card-action" aria-label={label} aria-pressed={mine === kind} disabled={loggedIn === undefined || pending} onClick={() => toggle(kind)}>
            {body}
          </button>
        );
      })}
    </>
  );
}
