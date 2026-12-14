"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { messages } from "@/lib/messages/en";
import { clearReactionAction, getMyReactionsAction, setReactionAction } from "./actions";
import type { ReactionKind } from "./reactions";

// Batch all cards mounted together into a single server read.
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
        const result = await getMyReactionsAction({ eventIds: ids.slice(i, i + 100) }).catch(() => null);
        if (result?.ok) Object.assign(kinds, result.kinds);
      }
      for (const [id, waiters] of batch) waiters.forEach((done) => done(kinds[id] ?? null));
    });
  });
}

export function useReaction(eventId: string, interested: number, going: number) {
  const { user, openLoginSheet, takeAction } = useAuth();
  const userId = user?.id;
  const [selection, setSelection] = useState<{ userId: string; eventId: string; kind: ReactionKind | null }>();
  const [counts, setCounts] = useState({ interested, going });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const loaded = selection?.userId === userId && selection?.eventId === eventId;
  const mine = loaded ? selection?.kind : null;

  function update(previous: ReactionKind | null, next: ReactionKind | null) {
    setCounts((old) => {
      const updated = { ...old };
      if (previous) updated[previous] = Math.max(0, updated[previous] - 1);
      if (next) updated[next]++;
      return updated;
    });
  }

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    async function load(id: string) {
      let kind = await myReaction(eventId);
      if (cancelled) return;
      const intent = takeAction(eventId, "reaction");
      if (intent?.kind === "reaction" && intent.reaction !== kind) {
        const result = await setReactionAction({ eventId, kind: intent.reaction }).catch(() => null);
        if (cancelled) return;
        if (result?.ok) {
          update(kind, intent.reaction);
          kind = intent.reaction;
        } else {
          setError(result?.error ?? messages.errors.generic);
        }
      }
      setSelection({ userId: id, eventId, kind });
    }
    void load(userId);
    return () => { cancelled = true; };
  }, [userId, eventId, takeAction]);

  async function toggle(kind: ReactionKind) {
    if (!userId || pending || !loaded) return;
    const next = mine === kind ? null : kind;
    setPending(true);
    setError("");
    try {
      const result = next ? await setReactionAction({ eventId, kind: next }) : await clearReactionAction({ eventId });
      if (!result.ok) return setError(result.error);
      update(mine ?? null, next);
      setSelection({ userId, eventId, kind: next });
    } catch {
      setError(messages.errors.generic);
    } finally {
      setPending(false);
    }
  }

  function signIn(kind: ReactionKind) {
    openLoginSheet({ action: { kind: "reaction", eventId, reaction: kind } });
  }

  return { loggedIn: user === undefined ? undefined : Boolean(user), mine, counts, pending: pending || !loaded, toggle, signIn, error };
}
