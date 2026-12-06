"use client";
import Link from "next/link";
import { startTransition, useEffect, useRef, useState } from "react";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { safeNextPath } from "@/lib/safe-next";
import { messages } from "@/lib/messages/en";
import { reportEventAction } from "./actions";
import { EVENT_REPORT_REASONS, type EventReportReason } from "./reports";

const m = messages.report;

/**
 * FR-VER-7: report an event. `undefined` while the session loads, `false` once known logged out.
 *
 * Checks the session itself rather than importing identity's shared AuthProvider context: that
 * context lives in a barrel (@/modules/identity) that also re-exports server-only code (session.ts,
 * profile.ts), and a "use client" file outside that module importing anything from it pulls the
 * whole barrel into the client bundle, which Next refuses to build. A plain /login?next= redirect
 * for the logged-out case avoids needing the shared sheet.
 */
export function ReportEventButton({ eventId }: { eventId: string }) {
  const [loggedIn, setLoggedIn] = useState<boolean | undefined>(undefined);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState<EventReportReason>("scam");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    createBrowserSupabase()
      .auth.getClaims()
      .then(({ data }) => {
        if (!cancelled) setLoggedIn(!!data?.claims?.sub);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loggedIn === undefined) return null;

  if (!loggedIn) {
    const target = safeNextPath(window.location.pathname + window.location.search);
    return (
      <Link href={`/login?next=${encodeURIComponent(target)}`} className="nav-link text-xs text-fg-muted underline">
        {messages.eventDetail.reportLink}
      </Link>
    );
  }

  function open() {
    setReason("scam");
    setNote("");
    setError(null);
    setDone(false);
    dialogRef.current?.showModal();
  }

  function submit() {
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await reportEventAction({ eventId, reason, note: note.trim() || undefined });
      setPending(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDone(true);
    });
  }

  return (
    <>
      <button type="button" onClick={open} className="nav-link text-xs text-fg-muted underline">
        {messages.eventDetail.reportLink}
      </button>
      <dialog
        ref={dialogRef}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        aria-labelledby="report-dialog-title"
        className="login-sheet"
      >
        <div className="relative flex flex-col gap-4 p-6 sm:p-8">
          <h2 id="report-dialog-title" className="text-xl font-bold text-fg">
            {m.dialogTitle}
          </h2>
          {done ? (
            <p className="text-sm text-fg">{m.submitted}</p>
          ) : (
            <>
              {error ? <p className="text-sm text-danger">{error}</p> : null}
              <fieldset className="flex flex-col gap-2">
                <legend className="text-sm font-medium text-fg">{m.reasonLabel}</legend>
                {EVENT_REPORT_REASONS.map((r) => (
                  <label key={r} className="flex items-center gap-2 text-sm text-fg">
                    <input
                      type="radio"
                      name="report-reason"
                      value={r}
                      checked={reason === r}
                      onChange={() => setReason(r)}
                      disabled={pending}
                    />
                    {m.reasons[r]}
                  </label>
                ))}
              </fieldset>
              <div className="flex flex-col gap-1">
                <label htmlFor="report-note" className="text-sm font-medium text-fg">
                  {m.noteLabel}
                </label>
                <textarea
                  id="report-note"
                  className="input"
                  rows={3}
                  maxLength={500}
                  placeholder={m.notePlaceholder}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  disabled={pending}
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" className="btn-secondary" onClick={() => dialogRef.current?.close()} disabled={pending}>
                  {m.cancel}
                </button>
                <button type="button" className="btn-solid" onClick={submit} disabled={pending}>
                  {m.submit}
                </button>
              </div>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
