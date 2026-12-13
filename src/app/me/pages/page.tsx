import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { listMyPagesWithStatus, PageCreateForm, type MyPageWithStatus } from "@/modules/pages";
import { getCurrentUser } from "@/modules/identity";

export const metadata: Metadata = { title: messages.pageCreate.myPagesHeading, robots: { index: false } };

const statusLabel: Record<MyPageWithStatus["status"], string> = {
  pending: messages.pageCreate.statusPending,
  approved: messages.pageCreate.statusApproved,
  rejected: messages.pageCreate.statusRejected,
};
const statusClass: Record<MyPageWithStatus["status"], string> = {
  pending: "chip text-warning",
  approved: "chip text-success",
  rejected: "chip text-danger",
};

// FR-PAGE-2 (#31). Dynamic: reads the session (SEC-14), so it is never cached (rule 7).
export default async function MyPagesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/me/pages");
  const pages = await listMyPagesWithStatus();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold text-fg">{messages.pageCreate.myPagesHeading}</h1>

      {pages.length === 0 ? (
        <p className="text-fg-muted">{messages.pageCreate.emptyPages}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {pages.map((p) => (
            <li key={p.id} className="card flex items-center justify-between gap-3">
              <Link href={p.status === "approved" ? `/p/${p.handle}` : `/me/pages/${p.handle}`} prefetch={false} className="font-semibold text-fg">
                {p.name}
              </Link>
              <div className="flex items-center gap-2">
                <span className={statusClass[p.status]}>{statusLabel[p.status]}</span>
                {/* FR-PAGE-7: owners and page admins manage the team. */}
                {p.type === "event_series" ? (
                  <Link href={`/me/pages/${p.handle}/editions`} prefetch={false} className="btn-secondary">
                    {messages.series.manage}
                  </Link>
                ) : null}
                <Link href={`/me/pages/${p.handle}/members`} prefetch={false} className="btn-secondary">
                  {messages.hostEvents.manageMembers}
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}

      <PageCreateForm userId={user.id} />
    </div>
  );
}
