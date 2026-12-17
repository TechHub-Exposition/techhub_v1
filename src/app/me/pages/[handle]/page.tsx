import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { listPageHostedEvents } from "@/modules/events";
import { getCurrentUser, getPublishingRights } from "@/modules/identity";
import { getRestrictedPage, listMyOwnedPageIds, PageDetailView } from "@/modules/pages";

export const metadata: Metadata = { robots: { index: false } };

type PageProps = {
  params: Promise<{ handle: string }>;
};

/**
 * FR-PAGE-1: dynamic authenticated route for the page's owner and admins to view it while
 * pending or rejected, keeping /p/[handle] cookie-less (RLS already scopes this to page members
 * and is_admin() - see pages_read in 20261211000000_page_members_roles.sql).
 */
export default async function RestrictedPagePreview({ params }: PageProps) {
  const { handle } = await params;
  const page = await getRestrictedPage(handle.toLowerCase());
  if (!page) notFound();
  const user = await getCurrentUser();
  const [events, rights, ownedIds] = await Promise.all([
    listPageHostedEvents(page.id),
    getPublishingRights(),
    user ? listMyOwnedPageIds(user.id) : Promise.resolve(new Set<string>()),
  ]);
  // FR-PAGE-4: owners (and Techhub admins) fix a pending or rejected page from here.
  const canEdit = ownedIds.has(page.id) || rights.isAdmin;

  return (
    <PageDetailView
      page={page}
      storageUrl={publicEnv().NEXT_PUBLIC_SUPABASE_URL}
      events={events}
      actions={
        canEdit ? (
          <Link href={`/me/pages/${page.handle}/edit`} prefetch={false} className="btn-secondary">
            {messages.pageEdit.editLink}
          </Link>
        ) : undefined
      }
    />
  );
}
