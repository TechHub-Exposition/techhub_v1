"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { messages } from "@/lib/messages/en";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { useAuth } from "./login-sheet";
import { Avatar } from "./avatar";
import { PROFILE_ROLES, type ProfileRole } from "./profile-schema";

/**
 * Header login state. Logged-in UI on cached pages hydrates on the client (NFR-PERF-3, SEC-14):
 * the server-rendered HTML is identical for every visitor. Display only; no access decisions.
 */
export function AuthStatus() {
  const { user: authenticatedUser, openLoginSheet } = useAuth();
  const pathname = usePathname();
  const user = process.env.NODE_ENV === "development" && pathname === "/dev/guest-preview" ? null : authenticatedUser;
  const userId = user?.id;
  const [profile, setProfile] = useState<{ id: string; name: string; handle: string | null; role: ProfileRole | null } | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    createBrowserSupabase().from("profiles").select("display_name, handle, role").eq("id", userId).maybeSingle().then(({ data }) => {
      if (!cancelled && data && typeof data.display_name === "string") {
        const role = PROFILE_ROLES.find((value) => value === data.role) ?? null;
        setProfile({ id: userId, name: data.display_name, handle: data.handle, role });
      }
    });
    return () => { cancelled = true; };
  }, [userId, pathname]);

  if (user === undefined) return <span className="meta-mono" aria-hidden>…</span>;
  if (user === null) {
    return (
      <Link
        href="/login"
        prefetch={false}
        className="site-guest-signup"
        aria-label={messages.auth.signUp}
        onClick={(e) => {
          e.preventDefault();
          openLoginSheet();
        }}
      >
        <svg className="site-guest-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></svg>
        <span className="site-guest-label">{messages.auth.signUp}</span>
      </Link>
    );
  }
  const currentProfile = profile?.id === user.id ? profile : null;
  const name = currentProfile?.name || user.name || messages.auth.signedInAs;
  return (
    <Link href={currentProfile?.handle ? `/u/${encodeURIComponent(currentProfile.handle)}` : "/me"} prefetch={false} className="nav-link site-account" aria-label={messages.me.viewProfile}>
      <Avatar key={user.avatarUrl} src={user.avatarUrl} name={name} size={40} />
      <span className="site-account-details"><span className="site-account-name">{name}</span>{currentProfile?.role && <span className="site-account-role">{messages.profile.roleLabel[currentProfile.role]}</span>}</span>
    </Link>
  );
}
