"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { startTransition, useEffect, useState } from "react";
import { messages } from "@/lib/messages/en";
import { safeNextPath } from "@/lib/safe-next";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { followPageAction, getMyFollowAction, unfollowPageAction } from "./follow-actions";

const p = messages.pages;

export function FollowButton({
  pageId,
  initialCount,
  initialLoggedIn,
  initialFollowing = false,
}: {
  pageId: string;
  initialCount: number;
  initialLoggedIn?: boolean;
  initialFollowing?: boolean;
}) {
  const pathname = usePathname();
  const [loggedIn, setLoggedIn] = useState<boolean | undefined>(initialLoggedIn);
  const [following, setFollowing] = useState(initialFollowing);
  const [count, setCount] = useState(initialCount);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    // Dynamic routes (/pages) pass initialLoggedIn/initialFollowing from a single server query
    // to avoid N+1 Server Action calls on mount; ISR routes (/p/[handle]) fetch per-user state here.
    if (initialLoggedIn !== undefined) return;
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
  }, [pageId, initialLoggedIn]);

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
          href={`/login?next=${encodeURIComponent(safeNextPath(pathname || "/pages"))}`}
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
