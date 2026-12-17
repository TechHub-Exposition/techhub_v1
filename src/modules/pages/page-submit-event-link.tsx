"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { messages } from "@/lib/messages/en";
import { createBrowserSupabase } from "@/lib/supabase/browser";

/**
 * FR-ORG-3: "Submit event" on a page, shown only to its owners and admins; FR-PAGE-4: owners also
 * get "Edit page". /p/[handle] is ISR-cached
 * and never reads the session (rule 7), so membership is checked here in the browser. RLS on
 * page_members returns rows only to the page's members; the events insert trigger is the real check.
 */
export function PageSubmitEventLink({ pageId, handle }: { pageId: string; handle: string }) {
  const [role, setRole] = useState<"owner" | "admin" | null>(null);

  useEffect(() => {
    let cancelled = false;
    const supabase = createBrowserSupabase();
    supabase.auth.getClaims().then(async ({ data }) => {
      const uid = data?.claims?.sub;
      if (!uid || cancelled) return;
      const { data: row } = await supabase
        .from("page_members")
        .select("role")
        .eq("page_id", pageId)
        .eq("user_id", uid)
        .maybeSingle();
      if (!cancelled) setRole((row?.role as "owner" | "admin" | undefined) ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [pageId]);

  if (!role) return null;
  return (
    <>
      {role === "owner" ? (
        <Link href={`/me/pages/${handle}/edit`} prefetch={false} className="btn-secondary" data-testid="page-edit-link">
          {messages.pageEdit.editLink}
        </Link>
      ) : null}
      <Link href={`/submit?page=${handle}`} prefetch={false} className="btn-primary" data-testid="page-submit-event">
        {messages.organiser.submitOnPage}
      </Link>
    </>
  );
}
