"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { messages } from "@/lib/messages/en";
import { safeNextPath } from "@/lib/safe-next";
import { LoginForm } from "./login-form";
import {
  clearPendingAction,
  savePendingAction,
  takePendingAction,
  type PendingAction,
  type PendingReplay,
} from "./pending-action";

/**
 * Client-side session state for cached public pages (NFR-PERF-3, SEC-14): the server HTML is the
 * same for every visitor, and this fills in who is logged in after hydration. Display only: it
 * makes no access decisions (RLS and Server Actions do).
 *
 * `undefined` while loading, `null` when logged out.
 */
export type ClientUser = { id: string; name: string | null; avatarUrl: string | null } | null | undefined;

export type LoginSheetRequest = {
  /** Where to land after login. Defaults to the current page. Always passed through safeNextPath. */
  next?: string;
  /**
   * FR-AUTH-4: what the user tried, handed back after login on the `next` page through
   * usePendingAction. A reaction is replayed; a comment only comes back as a draft. Set it from
   * the user's own click only, never from URL parameters (threat model E).
   */
  action?: PendingAction;
};

type AuthContextValue = {
  user: ClientUser;
  /** FR-AUTH-3: open the login sheet instead of navigating away. */
  openLoginSheet: (request?: LoginSheetRequest) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function currentPath(): string {
  return window.location.pathname + window.location.search + window.location.hash;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<ClientUser>(undefined);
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
    if (request?.action) savePendingAction(window.sessionStorage, request.action, target);
    else clearPendingAction(window.sessionStorage);
    setNext(target);
  }, []);

  // Open after the form has rendered with the right `next`, so the hidden input is never stale.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (next !== null && dialog && !dialog.open) dialog.showModal();
  }, [next]);

  const onClose = useCallback(() => {
    // Closed without logging in: forget the action, so it can't fire on a later login.
    clearPendingAction(window.sessionStorage);
    setNext(null);
    openerRef.current?.focus();
  }, []);

  const value = useMemo(() => ({ user, openLoginSheet }), [user, openLoginSheet]);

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
            <p className="mt-1 text-sm text-fg-muted">{messages.auth.sheetBody}</p>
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

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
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
    const replay = takePendingAction(window.sessionStorage, window.location.pathname + window.location.search, eventId);
    if (replay) onTakeRef.current(replay);
  }, [user, eventId]);
}
