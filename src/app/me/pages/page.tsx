import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import {
  listMyOwnedPageIds,
  listMyPagesWithStatus,
  listOutgoingTransfers,
  PageCreateForm,
  TransferControl,
  type MyPageWithStatus,
} from "@/modules/pages";
import { ListingSnippetPanel } from "@/modules/events";
import { getCurrentUser, getMyOrganiserRequest, getPublishingRights, PublishingNotice } from "@/modules/identity";
import { AccountNav } from "../account-nav";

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

// FR-PAGE-2 (#31), FR-ORG-3. Dynamic: reads the session (SEC-14), so it is never cached (rule 7).
// Only admins and organisers see the create form; the insert trigger and RLS enforce the same rule.
export default async function MyPagesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/me/pages");
  const [pages, rights, ownedIds, outgoing] = await Promise.all([
    listMyPagesWithStatus(),
    getPublishingRights(),
    listMyOwnedPageIds(user.id),
    listOutgoingTransfers(user.id),
  ]);
  const outgoingByPageId = new Map(outgoing.filter((t) => t.targetType === "page").map((t) => [t.targetId, t]));
  const canCreate = rights.isAdmin || rights.isOrganiser;
  const request = canCreate ? null : await getMyOrganiserRequest();

  return (
    <div className="flex flex-col gap-6">
      <AccountNav />
      <h1 className="text-3xl font-bold text-fg">{messages.pageCreate.myPagesHeading}</h1>

      {pages.length === 0 ? (
        <p className="text-fg-muted">{messages.pageCreate.emptyPages}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {pages.map((p) => (
            <li key={p.id} className="card flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Link href={p.status === "approved" ? `/p/${p.handle}` : `/me/pages/${p.handle}`} prefetch={false} className="min-w-0 font-semibold text-fg">
                  {p.name}
                </Link>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={statusClass[p.status]}>{statusLabel[p.status]}</span>
                  {/* FR-ORG-3: owners and page admins post events under an approved page. */}
                  {p.status === "approved" ? (
                    <Link href={`/submit?page=${p.handle}`} prefetch={false} className="btn-primary">
                      {messages.organiser.submitOnPage}
                    </Link>
                  ) : null}
                  {/* FR-PAGE-7: owners and page admins manage the team. */}
                  {p.type === "event_series" ? (
                    <Link href={`/me/pages/${p.handle}/editions`} prefetch={false} className="btn-secondary">
                      {messages.series.manage}
                    </Link>
                  ) : null}
                  {/* FR-PAGE-4: the owner edits the page (RLS: is_page_owner or is_admin). */}
                  {ownedIds.has(p.id) || rights.isAdmin ? (
                    <Link href={`/me/pages/${p.handle}/edit`} prefetch={false} className="btn-secondary">
                      {messages.pageEdit.editLink}
                    </Link>
                  ) : null}
                  <Link href={`/me/pages/${p.handle}/members`} prefetch={false} className="btn-secondary">
                    {messages.hostEvents.manageMembers}
                  </Link>
                </div>
              </div>
              {/* FR-PAGE-4 (#140): owners start the same two-step transfer as for events. */}
              {ownedIds.has(p.id) ? (
                <TransferControl
                  targetType="page"
                  targetId={p.id}
                  pendingTo={outgoingByPageId.get(p.id)?.toHandle ?? null}
                  pendingTransferId={outgoingByPageId.get(p.id)?.id ?? null}
                />
              ) : null}
              {/* FR-SEO-13: approved only, because the link has to resolve. */}
              {p.status === "approved" ? <ListingSnippetPanel kind="page" slug={p.handle} name={p.name} /> : null}
            </li>
          ))}
        </ul>
      )}

      {canCreate ? <PageCreateForm userId={user.id} /> : <PublishingNotice kind="page" request={request} />}
    </div>
  );
}
