"use client";
import { startTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { respondTransferAction } from "./transfer-actions";
import type { IncomingTransfer } from "./transfer-queries";

const m = messages.transfers;

/**
 * FR-SUB-11: "Transfers waiting for you" - the recipient accepts or declines; nothing changes
 * until they do. Shown on /me/submissions, above the submitter's own list.
 */
export function TransferInbox({ transfers }: { transfers: IncomingTransfer[] }) {
  const router = useRouter();
  const [items, setItems] = useState(transfers);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function respond(id: string, accept: boolean) {
    setPendingId(id);
    setError(null);
    startTransition(async () => {
      const result = await respondTransferAction({ transferId: id, accept });
      setPendingId(null);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setItems((prev) => prev.filter((t) => t.id !== id));
      router.refresh();
    });
  }

  if (items.length === 0) return null;

  return (
    <div className="card flex flex-col gap-3" data-testid="transfer-inbox">
      <h2 className="text-lg font-semibold text-fg">{m.inboxHeading}</h2>
      {error && <p className="text-sm text-danger">{error}</p>}
      <ul className="flex flex-col gap-3">
        {items.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 first:border-t-0 first:pt-0">
            <div className="flex flex-col gap-1">
              <span className="font-medium text-fg">{t.targetLabel ?? t.targetId}</span>
              <span className="text-sm text-fg-muted">
                {m.offeredBy} {t.fromHandle ? `@${t.fromHandle}` : "-"}
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn-secondary"
                disabled={pendingId === t.id}
                onClick={() => respond(t.id, true)}
              >
                {m.accept}
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={pendingId === t.id}
                onClick={() => respond(t.id, false)}
              >
                {m.decline}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
