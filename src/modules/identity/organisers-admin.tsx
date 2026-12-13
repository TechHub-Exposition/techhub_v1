"use client";
import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { messages } from "@/lib/messages/en";
import { resolveOrganiserRequestAction, revokeOrganiserAction, type OrganiserActionResult } from "./organiser-actions";
import type { OrganiserRequestRow, OrganiserRow } from "./organiser";

const m = messages.admin;
const o = messages.organiser;

function useRun() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  function run(action: () => Promise<OrganiserActionResult>) {
    setPending(true);
    setError(null);
    startTransition(async () => {
      const r = await action();
      setPending(false);
      if (!r.ok) setError(r.error);
      else router.refresh();
    });
  }
  return { pending, error, run };
}

function RequestRow({ request }: { request: OrganiserRequestRow }) {
  const { pending, error, run } = useRun();
  const [reason, setReason] = useState("");
  return (
    <li className="flex flex-col gap-2 border-b border-line/50 pb-3 text-sm last:border-0" data-testid={`organiser-request-${request.id}`}>
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="font-semibold text-fg">{request.orgName}</span>
        <span className="text-fg-muted">{request.orgRole}</span>
        <a href={`/u/${request.handle}`} className="text-fg-muted underline">@{request.handle}</a>
        {request.link && (
          <a href={request.link} target="_blank" rel="noopener noreferrer nofollow ugc" className="text-fg-muted underline">
            {request.link}
          </a>
        )}
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-xs text-fg-subtle">{m.organiserReasonLabel}</span>
        <input className="input" value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} />
      </label>
      {error && <p className="text-danger">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary" disabled={pending}
          onClick={() => run(() => resolveOrganiserRequestAction({ requestId: request.id, action: "approve" }))}>
          {m.organiserApprove}
        </button>
        <button type="button" className="btn-secondary" disabled={pending}
          onClick={() => run(() => resolveOrganiserRequestAction({ requestId: request.id, action: "decline", reason }))}>
          {m.organiserDecline}
        </button>
      </div>
    </li>
  );
}

function OrganiserRowItem({ organiser }: { organiser: OrganiserRow }) {
  const { pending, error, run } = useRun();
  const [reason, setReason] = useState("");
  return (
    <li className="flex flex-col gap-2 border-b border-line/50 pb-3 text-sm last:border-0">
      <div className="flex flex-wrap items-baseline gap-2">
        <a href={`/u/${organiser.handle}`} className="font-semibold text-fg">{organiser.displayName}</a>
        <span className="text-fg-muted">@{organiser.handle}</span>
        <span className="text-fg-subtle">
          {m.organiserGranted} {new Date(organiser.grantedAt).toLocaleDateString("en-GB", { timeZone: "Asia/Colombo" })}
        </span>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-fg-subtle">{m.organiserReasonLabel}</span>
          <input className="input" value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} />
        </label>
        <button type="button" className="btn-secondary" disabled={pending}
          onClick={() => run(() => revokeOrganiserAction({ userId: organiser.userId, reason }))}>
          {m.organiserRevoke}
        </button>
      </div>
      {error && <p className="text-danger">{error}</p>}
    </li>
  );
}

/** FR-ORG-4, -5: the admin queue of organiser requests, and the current organisers. */
export function OrganisersAdmin({ requests, organisers }: { requests: OrganiserRequestRow[]; organisers: OrganiserRow[] }) {
  return (
    <div className="flex flex-col gap-6">
      <section className="card flex flex-col gap-3">
        <h2 className="text-xl font-semibold text-fg">{m.organiserRequestsHeading}</h2>
        {requests.length === 0 ? (
          <p className="text-fg-muted">{m.organiserRequestsEmpty}</p>
        ) : (
          <ul className="flex flex-col gap-3">{requests.map((r) => <RequestRow key={r.id} request={r} />)}</ul>
        )}
      </section>
      <section className="card flex flex-col gap-3">
        <h2 className="text-xl font-semibold text-fg">{m.organisersHeading}</h2>
        {organisers.length === 0 ? (
          <p className="text-fg-muted">{m.organisersEmpty}</p>
        ) : (
          <ul className="flex flex-col gap-3">{organisers.map((u) => <OrganiserRowItem key={u.userId} organiser={u} />)}</ul>
        )}
      </section>
      <p className="text-xs text-fg-subtle">{o.intro}</p>
    </div>
  );
}
