import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { listEventCities } from "@/modules/events";
import { getCurrentUser, getPublishingRights } from "@/modules/identity";
import { getPageProposal, getRestrictedPage, listMyOwnedPageIds, PageEditForm } from "@/modules/pages";

export const metadata: Metadata = { title: messages.pageEdit.heading, robots: { index: false } };

type PageProps = { params: Promise<{ handle: string }> };

/**
 * FR-PAGE-3, FR-PAGE-4: owners and Techhub admins edit a page. Dynamic (reads the session, rule 7).
 * Page admins can't edit the page itself (FR-PAGE-7), so they get a 404 like anyone else; RLS on
 * pages_update is the real check.
 */
export default async function EditPagePage({ params }: PageProps) {
  const { handle } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/me/pages/${handle}/edit`)}`);

  const page = await getRestrictedPage(handle.toLowerCase());
  if (!page) notFound();
  const [rights, ownedIds, cities, proposal] = await Promise.all([
    getPublishingRights(),
    listMyOwnedPageIds(user.id),
    listEventCities(),
    getPageProposal(page.id),
  ]);
  if (!ownedIds.has(page.id) && !rights.isAdmin) notFound();

  return (
    <div className="page-column flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-fg">
          {page.name} — {messages.pageEdit.heading}
        </h1>
        <Link
          href={page.status === "approved" ? `/p/${page.handle}` : `/me/pages/${page.handle}`}
          prefetch={false}
          className="nav-link !px-0"
        >
          {messages.pageEdit.backToPage}
        </Link>
      </div>
      <PageEditForm
        key={page.handle}
        page={page}
        userId={user.id}
        isAdmin={rights.isAdmin}
        storageUrl={publicEnv().NEXT_PUBLIC_SUPABASE_URL}
        cities={cities}
        proposal={proposal}
      />
    </div>
  );
}
