"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { startTransition, useEffect, useState } from "react";
import { messages } from "@/lib/messages/en";
import { safeNextPath } from "@/lib/safe-next";
import { useAuth } from "@/lib/auth-context";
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
  const { user, openLoginSheet, takeAction } = useAuth();
  const loggedIn = user === undefined ? initialLoggedIn : Boolean(user);
  const [error, setError] = useState("");
  const [following, setFollowing] = useState(initialFollowing);
  const [count, setCount] = useState(initialCount);
  const [pending, setPending] = useState(false);
  const [loaded, setLoaded] = useState<string>();
  const sessionKey = user?.id ? `${user.id}:${pageId}` : undefined;

  useEffect(() => {
    if (!sessionKey) return;
    let cancelled = false;
    async function load() {
      const result = initialLoggedIn
        ? await Promise.resolve({ ok: true, following: initialFollowing })
        : await getMyFollowAction({ pageId }).catch(() => null);
      if (cancelled) return;
      setLoaded(sessionKey);
      if (!result?.ok) {
        setError(messages.errors.generic);
        return;
      }
      const intent = takeAction(pageId, "follow");
      if (intent && !result.following) {
        setPending(true);
        const saved = await followPageAction({ pageId }).catch(() => null);
        if (cancelled) return;
        setPending(false);
        if (!saved?.ok) return setError(saved?.error ?? messages.errors.generic);
        setCount((previous) => previous + 1);
        setFollowing(true);
      } else {
        setFollowing(result.following);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [pageId, sessionKey, initialLoggedIn, initialFollowing, takeAction]);

  function toggle() {
    setPending(true);
    setError("");
    startTransition(async () => {
      const action = following ? unfollowPageAction : followPageAction;
      const res = await action({ pageId }).catch(() => null);
      setPending(false);
      if (!res?.ok) return setError(res?.error ?? messages.errors.generic);
      if (res.following !== following) {
        setFollowing(res.following);
        setCount((prev) => Math.max(0, prev + (res.following ? 1 : -1)));
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {error && <span role="alert" className="text-sm text-danger">{error}</span>}
      {count > 0 && <span className="text-sm text-fg-muted">{p.followers(count)}</span>}
      {loggedIn === false && (
        <Link
          href={`/login?next=${encodeURIComponent(safeNextPath(pathname || "/pages"))}`}
          onClick={(event) => {
            event.preventDefault();
            openLoginSheet({ action: { kind: "follow", pageId } });
          }}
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
          disabled={pending || !sessionKey || loaded !== sessionKey}
          onClick={toggle}
        >
          {following ? p.following : p.follow}
        </button>
      )}
    </div>
  );
}
