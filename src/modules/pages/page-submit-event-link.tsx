"use client";

import Link from "next/link";
import { messages } from "@/lib/messages/en";
import { usePageAccess } from "./use-page-access";

/**
 * The links on /p/[handle] for the people who run the page. FR-PAGE-3, FR-PAGE-4: owners and Techhub
 * admins get "Edit page". FR-ORG-3: owners and page admins get "Submit event". UX only: pages_update
 * RLS and the events insert trigger are the real checks.
 */
export function PageSubmitEventLink({ pageId, handle }: { pageId: string; handle: string }) {
  const { role, isTechhubAdmin } = usePageAccess(pageId);
  return (
    <>
      {role === "owner" || isTechhubAdmin ? (
        <Link href={`/me/pages/${handle}/edit`} prefetch={false} className="btn-secondary" data-testid="page-edit-link">
          {messages.pageEdit.editLink}
        </Link>
      ) : null}
      {role ? (
        <Link href={`/submit?page=${handle}`} prefetch={false} className="btn-primary" data-testid="page-submit-event">
          {messages.organiser.submitOnPage}
        </Link>
      ) : null}
    </>
  );
}
