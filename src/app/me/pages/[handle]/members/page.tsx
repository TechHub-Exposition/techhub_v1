import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { getPageManageInfo, PageMembersManager } from "@/modules/pages";

export const metadata: Metadata = {
  title: messages.pageMembers.heading,
  robots: { index: false },
};

export default async function ManagePageMembersPage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  const page = await getPageManageInfo(handle);
  if (!page) notFound();

  return (
    <div className="page-column flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 text-3xl font-bold text-fg">
          {page.name} — {messages.pageMembers.heading}
        </h1>
        <Link href={`/p/${page.handle}`} prefetch={false} className="nav-link !px-0">
          {messages.pageMembers.backToPage}
        </Link>
      </div>
      <PageMembersManager page={page} />
    </div>
  );
}
