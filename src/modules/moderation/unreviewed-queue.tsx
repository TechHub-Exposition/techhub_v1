"use client";
import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { formatEventDateTimeSlt } from "@/lib/format-slt";
import { messages } from "@/lib/messages/en";
import {
  getSubmitterContactAction,
  revertEventEditAction,
  unpublishEventAction,
  type PublishedWithoutReviewRow,
} from "./actions";

const m = messages.admin;

// jsonb values (details, section rows) are objects: String() would print "[object Object]".
function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

// revert_event_edit() only reverts edits of the events row itself; auto-publications have no
// "before", and section edits can't be reverted through the events row.
const REVERTIBLE_ACTIONS = new Set(["event.edited_unreviewed", "event.edited"]);

function Diff({ before, after }: { before: Record<string, unknown> | null; after: Record<string, unknown> | null }) {
  const keys = Array.from(new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]));
  if (keys.length === 0) return null;
  return (
    <dl className="grid grid-cols-1 gap-1 text-sm">
      {keys.map((key) => (
        <div key={key} className="flex flex-wrap gap-2">
          <dt className="font-medium text-fg">{key}</dt>
          <dd className="text-danger line-through">{formatValue(before?.[key])}</dd>
          <dd className="text-success">{formatValue(after?.[key])}</dd>
        </div>
      ))}
    </dl>
  );
}

function UnreviewedCard({ row }: { row: PublishedWithoutReviewRow }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null | undefined>(undefined);

  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await action();
      setPending(false);
      if (!result.ok) setError(result.error ?? messages.errors.generic);
      else router.refresh();
    });
  }

  function showEmail() {
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await getSubmitterContactAction({ eventId: row.event_id });
      setPending(false);
      if (!result.ok) setError(result.error);
      else setEmail(result.email);
    });
  }

  return (
    <div className="card flex flex-col gap-3" data-testid="unreviewed-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-fg">{row.title}</h3>
          <p className="text-sm text-fg-muted">
            {row.action} · {formatEventDateTimeSlt(row.at)}
          </p>
        </div>
        {row.trusted && <span className="eyebrow text-success">{m.verifiedBadge}</span>}
      </div>

      <Diff before={row.before} after={row.after} />

      {error && <p className="text-sm text-danger">{error}</p>}
      {email !== undefined && <p className="text-sm text-fg-muted">{email ?? "—"}</p>}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-secondary"
          disabled={pending}
          onClick={() =>
            run(() => unpublishEventAction({ eventId: row.event_id, reason: m.sentToReviewReason, abuse: false, slug: row.slug }))
          }
        >
          {m.sendToReview}
        </button>
        {/* FR-VER-6: Unpublish = back to pending, hidden and reversible. */}
        <button
          type="button"
          className="btn-secondary"
          disabled={pending}
          onClick={() =>
            run(() =>
              unpublishEventAction({ eventId: row.event_id, reason: m.unpublishedReason, abuse: false, slug: row.slug }),
            )
          }
        >
          {m.unpublish}
        </button>
        {/* Confirmed abuse only: also sets removed_at, so the event URL answers 410 Gone. */}
        <button
          type="button"
          className="btn-danger"
          disabled={pending}
          onClick={() => {
            if (!window.confirm(m.removeForAbuseConfirm)) return;
            run(() =>
              unpublishEventAction({ eventId: row.event_id, reason: m.removedForAbuseReason, abuse: true, slug: row.slug }),
            );
          }}
        >
          {m.removeForAbuse}
        </button>
        {REVERTIBLE_ACTIONS.has(row.action) && (
          <button
            type="button"
            className="btn-secondary"
            disabled={pending}
            onClick={() => run(() => revertEventEditAction({ auditId: row.audit_id, slug: row.slug }))}
          >
            {m.revert}
          </button>
        )}
        <button type="button" className="btn-secondary" disabled={pending} onClick={showEmail}>
          {m.showEmail}
        </button>
      </div>
    </div>
  );
}

/** FR-ADM-11: events auto-published or edited without review in the last 14 days, verified first. */
export function UnreviewedQueue({ items }: { items: PublishedWithoutReviewRow[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-fg-muted">{m.emptyUnreviewed}</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      {items.map((row) => (
        <UnreviewedCard key={row.audit_id} row={row} />
      ))}
    </div>
  );
}
