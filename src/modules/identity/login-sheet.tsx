"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { messages } from "@/lib/messages/en";
import { safeNextPath } from "@/lib/safe-next";
import { LoginForm } from "./login-form";

/**
 * Client-side session state for cached public pages (NFR-PERF-3, SEC-14): the server HTML is the
 * same for every visitor, and this fills in who is logged in after hydration. Display only: it
 * makes no access decisions (RLS and Server Actions do).
 *
 * `undefined` while loading, `null` when logged out.
 */
export type ClientUser = { id: string; name: string | null } | null | undefined;

export type LoginSheetRequest = {
  /** Where to land after login. Defaults to the current page. Always passed through safeNextPath. */
  next?: string;
  // T1.5 (#43, FR-AUTH-4) adds the pending action here (e.g. Interested/Going) and replays it
  // after login. Keep this an options object so that stays a non-breaking change.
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
        setUser({ id: claims.sub, name: typeof meta.full_name === "string" ? meta.full_name : null });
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
    setNext(safeNextPath(request?.next ?? currentPath()));
  }, []);

  // Open after the form has rendered with the right `next`, so the hidden input is never stale.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (next !== null && dialog && !dialog.open) dialog.showModal();
  }, [next]);

  const onClose = useCallback(() => {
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
