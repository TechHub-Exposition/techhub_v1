"use client";

import Link from "next/link";
import { startTransition, useEffect, useState } from "react";
import { messages } from "@/lib/messages/en";
import { safeNextPath } from "@/lib/safe-next";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { followPageAction, getMyFollowAction, unfollowPageAction } from "./actions";

const p = messages.pages;

export function FollowButton({
  pageId,
  initialCount,
}: {
  pageId: string;
  initialCount: number;
}) {
  const [loggedIn, setLoggedIn] = useState<boolean | undefined>(undefined);
  const [following, setFollowing] = useState(false);
  const [count, setCount] = useState(initialCount);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    createBrowserSupabase()
      .auth.getClaims()
      .then(({ data }) => {
        if (cancelled) return;
        const isLoggedIn = Boolean(data?.claims?.sub);
        setLoggedIn(isLoggedIn);
        if (isLoggedIn) {
          getMyFollowAction({ pageId }).then((res) => {
            if (!cancelled && res.ok) setFollowing(res.following);
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pageId]);

  function toggle() {
    setPending(true);
    const wasFollowing = following;
    startTransition(async () => {
      const res = wasFollowing
        ? await unfollowPageAction({ pageId })
        : await followPageAction({ pageId });
      setPending(false);
      if (!res.ok) return;
      if (res.following !== wasFollowing) {
        setFollowing(res.following);
        setCount((prev) => Math.max(0, prev + (res.following ? 1 : -1)));
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="text-sm text-fg-muted">{p.followers(count)}</span>
      {loggedIn === false && (
        <Link
          href={`/login?next=${encodeURIComponent(safeNextPath(window.location.pathname + window.location.search))}`}
          className="btn-secondary"
        >
          {p.follow}
        </Link>
      )}
      {loggedIn === true && (
        <button
          type="button"
          className={following ? "btn-secondary" : "btn-primary"}
          aria-pressed={following}
          disabled={pending}
          onClick={toggle}
        >
          {following ? p.following : p.follow}
        </button>
      )}
    </div>
  );
}
