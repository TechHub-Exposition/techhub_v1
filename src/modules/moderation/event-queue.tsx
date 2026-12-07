"use client";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { publicEnv } from "@/lib/env";
import { formatEventDateTimeSlt } from "@/lib/format-slt";
import { messages } from "@/lib/messages/en";
import { getHostname, isSafeHttpsUrl } from "@/lib/safe-url";
import { approveEventAction, rejectEventAction } from "./actions";
import type { EventQueueItem } from "./queue";

const m = messages.admin;

function EventCard({ item }: { item: EventQueueItem }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const env = publicEnv();
  const coverUrl = item.coverPath
    ? `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${item.coverPath}`
    : null;

  function approve() {
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await approveEventAction({ eventId: item.id });
      setPending(false);
      if (!result.ok) setError(result.error);
      else router.refresh();
    });
  }

  function reject() {
    if (!reason.trim()) {
      setError(m.reasonRequired);
      return;
    }
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await rejectEventAction({ eventId: item.id, reason });
      setPending(false);
      if (!result.ok) setError(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="card flex flex-col gap-3" data-testid="admin-event-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-fg">{item.title}</h3>
          <p className="text-sm text-fg-muted">{formatEventDateTimeSlt(item.startsAt)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {item.isResubmission && <span className="eyebrow text-warning">{m.resubmissionBadge}</span>}
          {item.possibleDuplicate && <span className="eyebrow text-danger">{m.duplicateBadge}</span>}
        </div>
      </div>

      {coverUrl && (
        <Image
          src={coverUrl}
          alt=""
          width={480}
          height={240}
          unoptimized
          className="h-40 w-full rounded-lg object-cover"
        />
      )}

      <p className="text-sm text-fg">{item.summary}</p>

      <dl className="grid grid-cols-2 gap-2 text-sm text-fg-muted">
        <div>
          <dt className="font-medium text-fg">{m.submittedBy}</dt>
          <dd>{item.submitterHandle ?? "—"}</dd>
        </div>
        <div>
          <dt className="font-medium text-fg">{m.hostPage}</dt>
          <dd>{item.hostPageName ?? "—"}</dd>
        </div>
        <div>
          <dt className="font-medium text-fg">{m.claimedInstitution}</dt>
          <dd>{item.hostInstitutionName ?? "—"}</dd>
        </div>
        <div>
          <dt className="font-medium text-fg">{m.registrationDomain}</dt>
          <dd>{isSafeHttpsUrl(item.registrationUrl) ? getHostname(item.registrationUrl) : "—"}</dd>
        </div>
      </dl>

      {item.submitterNote && (
        <p className="text-sm text-fg-muted">
          <span className="font-medium text-fg">{m.submitterNoteLabel}: </span>
          {item.submitterNote}
        </p>
      )}

      <details>
        <summary className="cursor-pointer text-sm font-medium text-fg">{m.checklistTitle}</summary>
        <ul className="mt-2 list-inside list-disc text-sm text-fg-muted">
          {m.checklist.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </details>

      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="flex flex-wrap items-end gap-2">
        <button type="button" className="btn-primary" disabled={pending} onClick={approve}>
          {m.approve}
        </button>
        <input
          className="input"
          placeholder={m.reasonLabel}
          value={reason}
          onChange={(ev) => setReason(ev.target.value)}
          disabled={pending}
        />
        <button type="button" className="btn-danger" disabled={pending} onClick={reject}>
          {m.reject}
        </button>
      </div>
    </div>
  );
}

/** FR-ADM-2, -3, -6, -7: the pending-events approval queue. */
export function EventQueue({ items }: { items: EventQueueItem[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-fg-muted">{m.emptyEvents}</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      {items.map((item) => (
        <EventCard key={item.id} item={item} />
      ))}
    </div>
  );
}
