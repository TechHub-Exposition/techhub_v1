import { messages } from "@/lib/messages/en";
import { formatEventDate } from "@/modules/events";
import type { AssistedTransfer } from "./transfer-queries";

const m = messages.transfers;

/**
 * FR-SUB-12: "Moved by an admin" - items the caller used to own that an admin moved to someone
 * else (an assisted transfer lands as `accepted` immediately, so it never shows up in
 * TransferInbox/TransferControl's "open" lists). Read-only: there is nothing left to accept or
 * cancel. Shown on /me/submissions, above the submitter's own list.
 */
export function TransferMovedList({ transfers }: { transfers: AssistedTransfer[] }) {
  if (transfers.length === 0) return null;

  return (
    <div className="card flex flex-col gap-3" data-testid="transfer-moved-list">
      <h2 className="text-lg font-semibold text-fg">{m.movedHeading}</h2>
      <ul className="flex flex-col gap-3">
        {transfers.map((t) => (
          <li key={t.id} className="flex flex-col gap-1 border-t border-line pt-3 first:border-t-0 first:pt-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-medium text-fg">{t.targetLabel ?? t.id}</span>
              <span className="text-sm text-fg-muted">{t.toHandle ? m.movedTo(t.toHandle) : null}</span>
            </div>
            {t.reason ? (
              <p className="text-sm text-fg-body">
                <span className="font-semibold text-fg">{m.movedReason}:</span> {t.reason}
              </p>
            ) : null}
            {t.resolvedAt ? <p className="meta-mono">{formatEventDate(t.resolvedAt)}</p> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
