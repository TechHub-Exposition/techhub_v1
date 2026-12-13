"use client";
import { startTransition, useState } from "react";
import { messages } from "@/lib/messages/en";
import { adminTransferAction } from "./actions";

const m = messages.admin;

/**
 * FR-SUB-12 (#32): assisted transfer when the owner is unreachable. Target type picks whether
 * the key below is an event slug or a page handle; private.admin_transfer requires a reason.
 */
export function AdminTransferForm() {
  const [targetType, setTargetType] = useState<"event" | "page">("event");
  const [targetKey, setTargetKey] = useState("");
  const [toHandle, setToHandle] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  function submit() {
    setBusy(true);
    setError(null);
    setDone(false);
    startTransition(async () => {
      const result = await adminTransferAction({ targetType, targetKey: targetKey.trim(), toHandle: toHandle.trim(), reason });
      setBusy(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setTargetKey("");
      setToHandle("");
      setReason("");
      setDone(true);
    });
  }

  return (
    <form
      className="card flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <h2 className="text-lg font-semibold text-fg">{m.assistedTransferHeading}</h2>
      <p className="text-sm text-fg-muted">{m.assistedTransferHelp}</p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-semibold text-fg" htmlFor="admin-transfer-type">
            {m.transferTargetTypeLabel}
          </label>
          <select
            id="admin-transfer-type"
            className="input"
            value={targetType}
            onChange={(e) => setTargetType(e.target.value as "event" | "page")}
            disabled={busy}
          >
            <option value="event">{m.eventsTab}</option>
            <option value="page">{m.pagesTab}</option>
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-semibold text-fg" htmlFor="admin-transfer-key">
            {targetType === "event" ? m.transferTargetEventLabel : m.transferTargetPageLabel}
          </label>
          <input
            id="admin-transfer-key"
            className="input"
            value={targetKey}
            onChange={(e) => setTargetKey(e.target.value)}
            disabled={busy}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-semibold text-fg" htmlFor="admin-transfer-to">
            {m.transferToHandleLabel}
          </label>
          <input
            id="admin-transfer-to"
            className="input"
            value={toHandle}
            onChange={(e) => setToHandle(e.target.value)}
            disabled={busy}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-semibold text-fg" htmlFor="admin-transfer-reason">
          {m.transferReasonLabel}
        </label>
        <textarea
          id="admin-transfer-reason"
          className="input"
          rows={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          disabled={busy}
        />
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      {done && <p className="text-sm text-success">{m.assistedTransferDone}</p>}
      <button type="submit" className="btn-secondary self-start" disabled={busy}>
        {m.assistedTransferSubmit}
      </button>
    </form>
  );
}
