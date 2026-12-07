"use client";
import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import Link from "next/link";
import { messages } from "@/lib/messages/en";
import { unpublishEventAction } from "./actions";
import { resolveReportAction, unhideCommentReportAction } from "./reports-actions";
import type { AdminReportGroup } from "./reports";

const m = messages.admin;
const allReasons: Record<string, string> = { ...messages.report.reasons, ...messages.comments.reasons };

function ReportCard({ group }: { group: AdminReportGroup }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolved, setResolved] = useState(false);
  const [reason, setReason] = useState("");

  function resolve(action: "actioned" | "dismiss") {
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await resolveReportAction(
        group.targetType === "event"
          ? { targetType: "event", targetId: group.targetId, action }
          : { targetType: "comment", targetId: group.targetId, action: action === "actioned" ? "hide" : "dismiss" },
      );
      setPending(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setResolved(true);
      router.refresh();
    });
  }

  // FR-VER-6 + FR-VER-7: a report is only "actioned" if the admin can act on it from here. Unpublish
  // (back to pending, reason shown to the owner), then close every open report on the event.
  function unpublishAndResolve() {
    if (reason.trim().length < 3) {
      setError(m.unpublishReasonRequired);
      return;
    }
    setPending(true);
    setError(null);
    startTransition(async () => {
      const unpublished = await unpublishEventAction({
        eventId: group.targetId,
        reason: reason.trim(),
        abuse: false,
        slug: group.eventSlug ?? undefined,
      });
      if (!unpublished.ok) {
        setPending(false);
        setError(unpublished.error);
        return;
      }
      const result = await resolveReportAction({ targetType: "event", targetId: group.targetId, action: "actioned" });
      setPending(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setResolved(true);
      router.refresh();
    });
  }

  function unhide() {
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await unhideCommentReportAction({ targetId: group.targetId });
      setPending(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setResolved(true);
      router.refresh();
    });
  }

  if (resolved) return null;

  return (
    <li className="card flex flex-col gap-3" data-testid="report-card">
      <div className="flex flex-wrap items-center gap-2">
        {group.priority === "high" ? (
          <span className="rounded-full bg-danger/15 px-2.5 py-0.5 text-xs font-medium text-danger">
            {m.highPriorityBadge}
          </span>
        ) : null}
        <span className="text-sm font-medium text-fg">
          {group.targetType === "comment" ? `${m.commentOn} ` : null}
          {group.eventSlug ? (
            <Link href={`/e/${group.eventSlug}`} className="underline hover:text-gold-200">
              {group.eventTitle}
            </Link>
          ) : (
            group.eventTitle ?? `${group.targetType}/${group.targetId}`
          )}
        </span>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <ul className="flex flex-col gap-2 text-sm">
        {group.items.map((item) => (
          <li key={item.id} className="border-b border-line/50 pb-2 last:border-0">
            <p className="text-fg">
              <span className="font-medium">{allReasons[item.reason] ?? item.reason}</span>
              {" — "}
              <span className="text-fg-muted">
                {m.reportedBy} {item.reporterHandle ?? "?"}
              </span>
            </p>
            {item.note ? <p className="mt-1 text-fg-muted">{item.note}</p> : null}
          </li>
        ))}
      </ul>
      {group.targetType === "event" && group.eventSlug ? (
        <div className="flex flex-wrap items-end gap-2">
          <input
            className="input"
            placeholder={m.reasonLabel}
            value={reason}
            onChange={(ev) => setReason(ev.target.value)}
            disabled={pending}
          />
          <button type="button" className="btn-danger" disabled={pending} onClick={unpublishAndResolve}>
            {m.unpublishAndResolve}
          </button>
        </div>
      ) : null}
      <div className="flex gap-2">
        {group.targetType === "comment" && group.commentHidden ? (
          <button type="button" className="btn-secondary" disabled={pending} onClick={unhide}>
            {m.unhideAction}
          </button>
        ) : (
          <button type="button" className="btn-secondary" disabled={pending} onClick={() => resolve("actioned")}>
            {m.resolveAction}
          </button>
        )}
        <button type="button" className="btn-secondary" disabled={pending} onClick={() => resolve("dismiss")}>
          {m.dismissAction}
        </button>
      </div>
    </li>
  );
}

export function ReportsQueue({ groups }: { groups: AdminReportGroup[] }) {
  if (groups.length === 0) {
    return <p className="text-sm text-fg-muted">{m.emptyReports}</p>;
  }
  return (
    <ul className="flex flex-col gap-4">
      {groups.map((group) => (
        <ReportCard key={`${group.targetType}:${group.targetId}`} group={group} />
      ))}
    </ul>
  );
}
