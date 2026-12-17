import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { getCurrentUser } from "@/modules/identity";
import { getSeriesManageInfo, SeriesEditionsManager } from "@/modules/pages";

export const metadata: Metadata = {
  title: messages.series.manageHeading,
  robots: { index: false },
};

// FR-SER-3. Dynamic: reads the session, so it is never cached (rule 7).
export default async function ManageSeriesEditionsPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/me/pages/${handle}/editions`)}`);
  const info = await getSeriesManageInfo(handle);
  if (!info) notFound();

  return (
    <div className="page-column flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-fg">
          {info.page.name}: {messages.series.manageHeading}
        </h1>
        <Link href={`/p/${info.page.handle}`} prefetch={false} className="nav-link !px-0">
          {messages.pageMembers.backToPage}
        </Link>
      </div>
      <p className="text-fg-muted">{messages.series.manageIntro}</p>
      <SeriesEditionsManager info={info} userId={user.id} />
    </div>
  );
}
