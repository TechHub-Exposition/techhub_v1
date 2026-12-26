"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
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
  const { user, openLoginSheet } = useAuth();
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
    // Once per signed-in user, not per navigation.
  }, [userId]);

  if (user === undefined) return <span className="meta-mono" aria-hidden>…</span>;
  if (user === null) {
    return (
      <Link
        href="/login"
        prefetch={false}
        className="site-guest-signup"
        onClick={(e) => {
          // FR-AUTH-3: the sheet keeps the visitor on the page; /login is the no-JS fallback.
          e.preventDefault();
          openLoginSheet();
        }}
      >
        <svg className="site-guest-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></svg>
        <span className="site-guest-label">{messages.auth.signIn}</span>
      </Link>
    );
  }
  const currentProfile = profile?.id === user.id ? profile : null;
  const name = currentProfile?.name || user.name || messages.auth.signedInAs;
  const profileHref = currentProfile?.handle ? `/u/${encodeURIComponent(currentProfile.handle)}` : "/me";
  return (
    <AccountMenu name={name} profileHref={profileHref}>
      <Avatar key={user.avatarUrl} src={user.avatarUrl} name={name} size={40} />
      <span className="site-account-details"><span className="site-account-name">{name}</span>{currentProfile?.role && <span className="site-account-role">{messages.profile.roleLabel[currentProfile.role]}</span>}</span>
    </AccountMenu>
  );
}

/**
 * FR-AUTH-6: the avatar opens a menu with the account links and Sign out. Sign-out runs in the
 * browser client, which owns the session cookies on cached pages: signOut() revokes the session and
 * clears the cookies; AuthProvider hears SIGNED_OUT and the router refresh drops any logged-in UI. /me keeps a server-side form as the
 * no-JS fallback.
 */
function AccountMenu({ name, profileHref, children }: { name: string; profileHref: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function signOut() {
    setBusy(true);
    const supabase = createBrowserSupabase();
    // Revoke the session on the server; if that call fails, still clear the cookies here.
    const { error } = await supabase.auth.signOut();
    if (error) await supabase.auth.signOut({ scope: "local" });
    // SIGNED_OUT resets the header through AuthProvider; refresh drops server-rendered session UI.
    setOpen(false);
    setBusy(false);
    router.push("/");
    router.refresh();
  }

  const close = () => setOpen(false);
  return (
    <div ref={rootRef} className="site-account-menu">
      <button
        ref={buttonRef}
        type="button"
        className="site-account"
        aria-label={`${messages.auth.accountMenu}: ${name}`}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((v) => !v)}
      >
        {children}
      </button>
      {open && (
        <div id={menuId} className="site-account-popup">
          <Link href={profileHref} prefetch={false} onClick={close}>{messages.me.viewProfile}</Link>
          <Link href="/me" prefetch={false} onClick={close}>{messages.auth.account}</Link>
          <Link href="/me/saved" prefetch={false} onClick={close}>{messages.me.saved}</Link>
          <Link href="/me/pages" prefetch={false} onClick={close}>{messages.me.myPages}</Link>
          <Link href="/me/submissions" prefetch={false} onClick={close}>{messages.me.mySubmissions}</Link>
          <button type="button" onClick={signOut} disabled={busy} data-testid="sign-out">{messages.auth.signOut}</button>
        </div>
      )}
    </div>
  );
}
