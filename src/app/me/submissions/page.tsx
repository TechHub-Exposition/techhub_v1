import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import {
  eventEditPath,
  eventPath,
  eventPreviewPath,
  formatEventDate,
  ListingSnippetPanel,
  listMySubmissions,
  type SubmissionStatus,
} from "@/modules/events";
import { getCurrentUser } from "@/modules/identity";
import {
  listIncomingTransfers,
  listOutgoingTransfers,
  listRecentAssistedTransfers,
  TransferControl,
  TransferInbox,
  TransferMovedList,
} from "@/modules/pages";
import { AccountNav } from "../account-nav";

export const metadata: Metadata = { title: messages.submissions.title, robots: { index: false } };

const statusClass: Record<SubmissionStatus, string> = {
  pending: "chip text-warning",
  approved: "chip text-success",
  rejected: "chip text-danger",
  cancelled: "chip",
  removed: "chip text-danger",
};

// FR-AUTH-7. Reads the session, so it is dynamic and never cached (SEC-14). Who sees what is
// decided by RLS on events: a rejection reason is readable only by the submitter, page owners and
// admins; the submitted_by filter narrows this list to the caller's own submissions.
export default async function MySubmissionsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/me/submissions");
  const [submissions, incomingTransfers, outgoingTransfers, movedTransfers] = await Promise.all([
    listMySubmissions(user.id),
    listIncomingTransfers(user.id),
    listOutgoingTransfers(user.id),
    listRecentAssistedTransfers(user.id),
  ]);
  const outgoingByEventId = new Map(outgoingTransfers.filter((t) => t.targetType === "event").map((t) => [t.targetId, t]));

  return (
    <div className="flex flex-col gap-6">
      <AccountNav />
      <h1 className="text-3xl font-bold text-fg">{messages.submissions.title}</h1>
      <TransferInbox transfers={incomingTransfers} />
      <TransferMovedList transfers={movedTransfers} />
      {submissions.length === 0 ? (
        <div className="card flex flex-col items-start gap-4">
          <p className="text-fg-muted">{messages.submissions.empty}</p>
          <Link href="/submit" prefetch={false} className="btn-primary">
            {messages.submissions.submitFirst}
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="submissions">
          {submissions.map((s) => {
            const live = s.status === "approved" || s.status === "cancelled";
            return (
              <li key={s.slug} className="card flex flex-col gap-3" data-testid="submission">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Link href={live ? eventPath(s.slug) : eventPreviewPath(s.slug)} className="min-w-0 font-medium text-fg hover:underline">
                    {s.title}
                  </Link>
                  <span className={statusClass[s.status]} data-testid="submission-status">
                    {messages.submissions.status[s.status]}
                  </span>
                </div>
                <p className="meta-mono">
                  {formatEventDate(s.startsAt)} · {messages.submissions.submitted} {formatEventDate(s.submittedAt)}
                </p>
                {s.status === "pending" && (
                  <p className="text-sm text-fg-muted">{messages.submissions.awaitingReview}</p>
                )}
                {s.reason && (
                  <p className="text-sm text-fg-body" data-testid="submission-reason">
                    <span className="font-semibold text-fg">{messages.submissions.reason}:</span> {s.reason}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-4">
                  {(s.status === "pending" || s.status === "approved" || s.status === "rejected") && (
                    <Link href={eventEditPath(s.slug)} prefetch={false} className="nav-link self-start !px-0">
                      {s.status === "rejected" ? messages.submissions.revise : messages.submissions.edit}
                    </Link>
                  )}
                  {s.status !== "removed" && (
                    <TransferControl
                      targetType="event"
                      targetId={s.id}
                      pendingTo={outgoingByEventId.get(s.id)?.toHandle ?? null}
                      pendingTransferId={outgoingByEventId.get(s.id)?.id ?? null}
                    />
                  )}
                </div>
                {/* FR-SEO-13: approved only, because the link has to resolve. */}
                {s.status === "approved" && <ListingSnippetPanel kind="event" slug={s.slug} name={s.title} />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
