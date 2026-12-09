"use client";
import { startTransition, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { cancelTransferAction, startTransferAction } from "./transfer-actions";
import type { TransferTargetType } from "./transfer-schemas";

const m = messages.transfers;

/**
 * FR-SUB-11: start an ownership transfer from an item the user owns (an event or a page), or -
 * if one is already open - show its state with a Cancel button. One per owned item.
 */
export function TransferControl({
  targetType,
  targetId,
  pendingTo,
  pendingTransferId,
}: {
  targetType: TransferTargetType;
  targetId: string;
  /** Set when an open outgoing transfer already exists for this item. */
  pendingTo: string | null;
  pendingTransferId: string | null;
}) {
  const router = useRouter();
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [handle, setHandle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function start() {
    const trimmed = handle.trim();
    if (!trimmed) return;
    setBusy(true);
    setError(null);
    startTransition(async () => {
      const result = await startTransferAction({ targetType, targetId, toHandle: trimmed });
      setBusy(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOpen(false);
      setHandle("");
      router.refresh();
    });
  }

  function cancel(transferId: string) {
    setBusy(true);
    setError(null);
    startTransition(async () => {
      const result = await cancelTransferAction({ transferId });
      setBusy(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  if (pendingTo && pendingTransferId) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-fg-muted">{m.pendingTransfer(pendingTo)}</span>
        <button type="button" className="nav-link !px-0" disabled={busy} onClick={() => cancel(pendingTransferId)}>
          {m.cancelPending}
        </button>
      </div>
    );
  }

  if (!open) {
    return (
      <button type="button" className="nav-link self-start !px-0" onClick={() => setOpen(true)}>
        {m.transferAction}
      </button>
    );
  }

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start();
      }}
    >
      <div className="flex flex-col gap-1">
        <label className="text-xs font-semibold text-fg" htmlFor={inputId}>
          {m.toHandleLabel}
        </label>
        <input
          id={inputId}
          className="input"
          placeholder={m.toHandlePlaceholder}
          value={handle}
          onChange={(e) => setHandle(e.target.value)}
          disabled={busy}
        />
      </div>
      <button type="submit" className="btn-secondary" disabled={busy}>
        {m.transferSubmit}
      </button>
      <button type="button" className="nav-link !px-0" disabled={busy} onClick={() => setOpen(false)}>
        {m.transferCancel}
      </button>
      {error && <p className="w-full text-sm text-danger">{error}</p>}
    </form>
  );
}
