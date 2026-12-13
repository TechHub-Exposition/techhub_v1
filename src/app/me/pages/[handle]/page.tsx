import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { publicEnv } from "@/lib/env";
import { listPageHostedEvents } from "@/modules/events";
import { getRestrictedPage, PageDetailView } from "@/modules/pages";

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
  const events = await listPageHostedEvents(page.id);

  return <PageDetailView page={page} storageUrl={publicEnv().NEXT_PUBLIC_SUPABASE_URL} events={events} />;
}
