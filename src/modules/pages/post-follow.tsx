"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth-context";
import { messages } from "@/lib/messages/en";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { followPageAction, unfollowPageAction } from "./follow-actions";

const p = messages.pages;
type PageState = { following: boolean; pending?: boolean; error?: string };
type Controls = {
  states: Map<string, PageState>;
  change: (id: string, follow: boolean) => void;
  retry?: () => void;
};
const Context = createContext<Controls | null>(null);

type Props = { pageIds: string[]; children: ReactNode };

// One lookup for all visible organisers. Reset private state when the account or feed changes.
export function PostFollows({ pageIds, children }: Props) {
  const { user } = useAuth();
  if (!user || !pageIds.length) return children;
  return (
    <SignedInFollows key={user.id + ":" + pageIds.join(",")} userId={user.id} pageIds={pageIds}>
      {children}
    </SignedInFollows>
  );
}

function SignedInFollows({ userId, pageIds, children }: Props & { userId: string }) {
  const { takeAction } = useAuth();
  const [states, setStates] = useState(new Map<string, PageState>());
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const busy = useRef(new Set<string>());
  const ids = pageIds.join(",");

  const change = useCallback(async (pageId: string, follow: boolean) => {
    if (busy.current.has(pageId)) return;
    busy.current.add(pageId);
    setStates(old => new Map(old).set(pageId, { following: !follow, pending: true }));
    const action = follow ? followPageAction : unfollowPageAction;
    const result = await action({ pageId }).catch(() => null);
    busy.current.delete(pageId);
    setStates(old => new Map(old).set(pageId, result?.ok
      ? { following: result.following }
      : { following: !follow, error: result?.error ?? messages.errors.generic }));
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const pages = ids.split(",");
      const { data, error } = await createBrowserSupabase().from("page_follows")
        .select("page_id").eq("user_id", userId).in("page_id", pages).abortSignal(controller.signal);
      if (controller.signal.aborted) return;
      if (error) { setFailed(true); return; }
      const followed = new Set(data.map(row => row.page_id));
      setStates(new Map(pages.map(id => [id, { following: followed.has(id) }])));
      for (const id of pages) {
        if (takeAction(id, "follow") && !followed.has(id)) void change(id, true);
      }
    }
    void load().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [ids, userId, takeAction, attempt, change]);

  function retry() {
    setFailed(false);
    setAttempt(n => n + 1);
  }
  return <Context.Provider value={{ states, change, retry: failed ? retry : undefined }}>{children}</Context.Provider>;
}

export function PostFollowButton({ pageId, name }: { pageId: string; name: string }) {
  const { user, openLoginSheet } = useAuth();
  const controls = useContext(Context);
  const state = controls?.states.get(pageId);
  const label = controls?.retry ? messages.pageError.retry : state?.following ? p.following : p.follow;

  function click() {
    if (!user) openLoginSheet({ action: { kind: "follow", pageId } });
    else if (controls?.retry) controls.retry();
    else if (state) controls?.change(pageId, !state.following);
  }

  return (
    <div className="post-follow">
      <button type="button" onClick={click} aria-label={`${label} ${name}`}
        aria-pressed={state?.following} title={state?.following ? p.unfollow : undefined}
        disabled={user === undefined || Boolean(user && !controls?.retry && (!state || state.pending))}>
        <span>{label}</span>
      </button>
      {state?.error && <span role="alert" className="text-xs text-danger">{state.error}</span>}
    </div>
  );
}
