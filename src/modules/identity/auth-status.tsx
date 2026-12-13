"use client";
import Link from "next/link";
import { messages } from "@/lib/messages/en";
import { useAuth } from "./login-sheet";
import { Avatar } from "./avatar";

/**
 * Header login state. Logged-in UI on cached pages hydrates on the client (NFR-PERF-3, SEC-14):
 * the server-rendered HTML is identical for every visitor. Display only; no access decisions.
 */
export function AuthStatus() {
  const { user, openLoginSheet } = useAuth();

  if (user === undefined) return <span className="meta-mono" aria-hidden>…</span>;
  if (user === null) {
    return (
      <Link
        href="/login"
        prefetch={false}
        className="btn-primary"
        onClick={(e) => {
          e.preventDefault();
          openLoginSheet();
        }}
      >
        {messages.auth.signIn}
      </Link>
    );
  }
  return (
    <Link href="/me" prefetch={false} className="nav-link" aria-label={messages.profileForm.editTitle}>
      <Avatar key={user.avatarUrl} src={user.avatarUrl} name={user.name || messages.auth.signedInAs} size={40} />
    </Link>
  );
}
