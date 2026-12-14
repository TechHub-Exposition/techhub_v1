"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { messages } from "@/lib/messages/en";
import { safeNextPath } from "@/lib/safe-next";
import { LoginForm } from "./login-form";
import {
  clearPendingAction,
  savePendingAction,
  takePendingAction,
  type PendingReplay,
} from "./pending-action";

import { AuthContext, useAuth, type ClientUser, type LoginIntent, type LoginSheetRequest } from "@/lib/auth-context";
export { useAuth, type ClientUser, type LoginSheetRequest } from "@/lib/auth-context";

// Some browsers block even reading the sessionStorage property. Keep that access
// inside the pending-action helpers' try/catch blocks.
const intentStorage = {
  getItem: (key: string) => window.sessionStorage.getItem(key),
  setItem: (key: string, value: string) => window.sessionStorage.setItem(key, value),
  removeItem: (key: string) => window.sessionStorage.removeItem(key),
};

function takeAction(id: string, kind: LoginIntent["kind"]) {
  const path = window.location.pathname + window.location.search;
  return takePendingAction(intentStorage, path, id, Date.now(), kind)?.action ?? null;
}

function currentPath(): string {
  return window.location.pathname + window.location.search + window.location.hash;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<ClientUser>(undefined);
  const [intent, setIntent] = useState<LoginIntent["kind"]>();
  const [next, setNext] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabase();
    let cancelled = false;
    const load = () =>
      supabase.auth.getClaims().then(({ data }) => {
        if (cancelled) return;
        const claims = data?.claims;
        if (!claims?.sub) return setUser(null);
        // Display only. user_metadata is user-writable: never use it for authorization (SEC-2).
        const meta = (claims.user_metadata ?? {}) as Record<string, unknown>;
        const avatar = meta.avatar_url ?? meta.picture;
        setUser({
          id: claims.sub,
          name: typeof meta.full_name === "string" ? meta.full_name : null,
          avatarUrl: typeof avatar === "string" && avatar.startsWith("https://") ? avatar : null,
        });
      });
    load();
    // INITIAL_SESSION duplicates the load() above; react only to real sign-in/out/refresh events.
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "INITIAL_SESSION") void load();
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  const openLoginSheet = useCallback((request?: LoginSheetRequest) => {
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const target = safeNextPath(request?.next ?? currentPath());
    clearPendingAction(intentStorage);
    const action = request?.action;
    setIntent(action && savePendingAction(intentStorage, action, target) ? action.kind : undefined);
    setNext(target);
  }, []);

  // Open after the form has rendered with the right `next`, so the hidden input is never stale.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (next !== null && dialog && !dialog.open) dialog.showModal();
  }, [next]);

  const onClose = useCallback(() => {
    // Closed without logging in: forget the action, so it can't fire on a later login.
    clearPendingAction(intentStorage);
    setNext(null);
    openerRef.current?.focus();
  }, []);

  const value = useMemo(() => ({ user, openLoginSheet, takeAction }), [user, openLoginSheet]);

  return (
    <AuthContext.Provider value={value}>
      {children}
      {/* Native <dialog> + showModal(): focus trap, Escape to close and inert background (NFR-UX-3). */}
      <dialog
        ref={dialogRef}
        onClose={onClose}
        onClick={(e) => {
          // A click on the backdrop lands on the <dialog> element itself.
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        aria-labelledby="login-sheet-title"
        className="login-sheet"
        data-testid="login-sheet"
      >
        <div className="relative flex flex-col gap-5 p-6 sm:p-8">
          <div className="pr-10">
            <h2 id="login-sheet-title" className="text-xl font-bold text-fg">
              {messages.auth.sheetTitle}
            </h2>
            <p className="mt-1 text-sm text-fg-muted">{intent ? messages.auth.intentHelp[intent] : messages.auth.sheetBody}</p>
          </div>
          {next !== null && <LoginForm next={next} />}
          {/* Last in DOM order so showModal() focuses "Continue with Google" first. */}
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="nav-link absolute right-4 top-4"
            aria-label={messages.auth.sheetClose}
          >
            ✕
          </button>
        </div>
      </dialog>
    </AuthContext.Provider>
  );
}

/**
 * A link to a page or action that needs login (Submit, later Interested/Going, comment, report).
 * Logged out: opens the login sheet and returns to `href` afterwards. Logged in, or session not
 * known yet: a normal link (the target is dynamic and sends a logged-out visitor to /login itself).
 * Server HTML always holds the plain link, so it works without JavaScript too.
 */
export function LoginRequiredLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  const { user, openLoginSheet } = useAuth();
  const target = safeNextPath(href);
  return (
    <Link
      href={user === null ? `/login?next=${encodeURIComponent(target)}` : target}
      prefetch={false}
      className={className}
      onClick={(e) => {
        if (user !== null) return;
        e.preventDefault();
        openLoginSheet({ next: target });
      }}
    >
      {children}
    </Link>
  );
}

/**
 * FR-AUTH-4: once the user is logged in, hands back the action they tried on this page for this
 * event, once. `mode: "replay"` is an idempotent reaction to set (never toggle); `mode:
 * "restore-draft"` is comment text to put back in the composer. Never post it: the user presses
 * Send. Used by the engagement module's reaction buttons and comment composer.
 */
export function usePendingAction(eventId: string, onTake: (replay: PendingReplay) => void) {
  const { user } = useAuth();
  const onTakeRef = useRef(onTake);
  useEffect(() => {
    onTakeRef.current = onTake;
  });
  useEffect(() => {
    if (!user) return;
    const replay = takePendingAction(intentStorage, window.location.pathname + window.location.search, eventId);
    if (replay) onTakeRef.current(replay);
  }, [user, eventId]);
}
