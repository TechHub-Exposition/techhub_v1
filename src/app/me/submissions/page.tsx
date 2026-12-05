import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import {
  eventEditPath,
  eventPath,
  eventPreviewPath,
  formatEventDate,
  listMySubmissions,
  type SubmissionStatus,
} from "@/modules/events";
import { getCurrentUser } from "@/modules/identity";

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
  const submissions = await listMySubmissions(user.id);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold text-fg">{messages.submissions.title}</h1>
      {/* FR-SUB-11/12 (#32) adds "Transfers waiting for you" above this list. */}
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
              <li key={s.slug} className="card flex flex-col gap-3 !p-5" data-testid="submission">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Link href={live ? eventPath(s.slug) : eventPreviewPath(s.slug)} className="font-medium text-fg hover:underline">
                    {s.title}
                  </Link>
                  <span className={statusClass[s.status]} data-testid="submission-status">
                    {messages.submissions.status[s.status]}
                  </span>
                </div>
                <p className="meta-mono">
                  {formatEventDate(s.startsAt)} · {messages.submissions.submitted} {formatEventDate(s.submittedAt)}
                </p>
                {s.reason && (
                  <p className="text-sm text-fg-body" data-testid="submission-reason">
                    <span className="font-semibold text-fg">{messages.submissions.reason}:</span> {s.reason}
                  </p>
                )}
                {(s.status === "pending" || s.status === "approved" || s.status === "rejected") && (
                  <Link href={eventEditPath(s.slug)} prefetch={false} className="nav-link self-start !px-0">
                    {messages.submissions.edit}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
