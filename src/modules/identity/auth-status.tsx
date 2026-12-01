"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { messages } from "@/lib/messages/en";

/**
 * Logged-in UI on cached pages hydrates on the client (NFR-PERF-3, SEC-14): the server-rendered
 * HTML is identical for every visitor, and this component fills in the session afterwards.
 * Display only; it makes no access decisions.
 */
export function AuthStatus() {
  const [label, setLabel] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    const supabase = createBrowserSupabase();
    supabase.auth.getClaims().then(({ data }) => {
      const meta = (data?.claims?.user_metadata ?? {}) as Record<string, unknown>;
      setLabel(data?.claims ? (typeof meta.full_name === "string" ? meta.full_name : "") : null);
    });
  }, []);

  if (label === undefined) return <span className="meta-mono" aria-hidden>…</span>;
  if (label === null) {
    return (
      <Link href="/login" className="btn-primary">
        {messages.auth.signIn}
      </Link>
    );
  }
  return (
    <Link href="/me" className="nav-link">
      {label || messages.auth.signedInAs}
    </Link>
  );
}
