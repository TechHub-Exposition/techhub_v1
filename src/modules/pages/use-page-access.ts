"use client";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { createBrowserSupabase } from "@/lib/supabase/browser";

export type PageAccess = { role: "owner" | "admin" | null; isTechhubAdmin: boolean };

const NO_ACCESS: PageAccess = { role: null, isTechhubAdmin: false };

/**
 * What the visitor may do on a page, for links on public pages. Those are ISR-cached and never read
 * the session (rule 7), so it is checked here in the browser. UX only: RLS returns a member's own
 * page_members row, and Postgres authorizes every write. `pageId` is null for an event with no host page.
 */
export function usePageAccess(pageId: string | null): PageAccess {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [found, setFound] = useState<{ userId: string; pageId: string | null; access: PageAccess } | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const supabase = createBrowserSupabase();
    Promise.all([
      pageId
        ? supabase.from("page_members").select("role").eq("page_id", pageId).eq("user_id", userId)
            .maybeSingle<{ role: "owner" | "admin" }>()
        : null,
      supabase.rpc("my_publishing_rights").maybeSingle<{ is_admin: boolean }>(),
    ]).then(([member, rights]) => {
      if (cancelled) return;
      setFound({ userId, pageId, access: { role: member?.data?.role ?? null, isTechhubAdmin: rights.data?.is_admin === true } });
    });
    return () => {
      cancelled = true;
    };
  }, [pageId, userId]);

  // An answer for another account or page (after a logout or a client-side navigation) doesn't count.
  return found && found.userId === userId && found.pageId === pageId ? found.access : NO_ACCESS;
}
