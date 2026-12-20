"use client";
import { useState, useTransition } from "react";
import { messages } from "@/lib/messages/en";
import { updateNotifyRemindersAction } from "./actions";

const m = messages.notificationsPage;

/**
 * FR-NOTIF-4, -7: the desktop right column's "Notify me about" card. Only the toggles that exist
 * today: Event reminders (editable here and on the profile editor). "Your submissions" (decisions
 * on things you submit) stays always-on text, not a switch, since those are transactional
 * (#201/#202 fire regardless of a preference - mirrors the SRS's own reasoning for excluding it).
 */
export function NotifyAboutCard({ notifyReminders }: { notifyReminders: boolean }) {
  const [checked, setChecked] = useState(notifyReminders);
  const [pending, startTransition] = useTransition();

  function toggle() {
    const next = !checked;
    setChecked(next);
    startTransition(async () => {
      const result = await updateNotifyRemindersAction(next);
      if (!result.ok) setChecked(!next);
    });
  }

  return (
    <aside className="card hidden h-fit flex-col gap-4 lg:flex">
      <h2 className="eyebrow">{m.notifyAboutHeading}</h2>
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={checked}
          disabled={pending}
          onChange={toggle}
          className="mt-1 size-4 accent-gold-400"
          aria-describedby="notif-reminders-help"
        />
        <span className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold text-fg">{m.eventReminders}</span>
          <span id="notif-reminders-help" className="text-xs text-fg-muted">
            {m.eventRemindersHelp}
          </span>
        </span>
      </label>
      <div className="flex items-start gap-3">
        <span className="mt-1 size-4 rounded-sm border border-line bg-surface-2" aria-hidden="true" />
        <span className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold text-fg">{m.yourSubmissions}</span>
          <span className="text-xs text-fg-muted">{m.yourSubmissionsHelp}</span>
        </span>
      </div>
    </aside>
  );
}
