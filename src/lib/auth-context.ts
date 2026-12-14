"use client";
import { createContext, useContext } from "react";

// UI contract for client components. The identity provider validates and consumes intents.
export type LoginIntent =
  | { kind: "reaction"; eventId: string; reaction: "interested" | "going" }
  | { kind: "comment-draft"; eventId: string; parentId: string | null; body: string }
  | { kind: "follow"; pageId: string };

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
   * takeAction. A reaction is replayed; a comment only comes back as a draft. Set it from
   * the user's own click only, never from URL parameters (threat model E).
   */
  action?: LoginIntent;
};

type AuthContextValue = {
  takeAction: (id: string, kind: LoginIntent["kind"]) => LoginIntent | null;
  user: ClientUser;
  /** FR-AUTH-3: open the login sheet instead of navigating away. */
  openLoginSheet: (request?: LoginSheetRequest) => void;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
