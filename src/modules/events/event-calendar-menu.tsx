"use client";

import { useState } from "react";
import { messages } from "@/lib/messages/en";
import { useDismissEventAction } from "./use-dismiss-event-action";

export function EventCalendarMenu({
  title,
  icsPath,
  googleUrl,
  variant = "card",
}: {
  title: string;
  icsPath: string;
  googleUrl: string;
  variant?: "card" | "detail";
}) {
  const labels = messages.eventCard;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useDismissEventAction(menuOpen, () => setMenuOpen(false));

  if (variant === "card") {
    return (
      <div ref={menuRef} className="event-action event-action--calendar" data-open={menuOpen} onKeyDown={(event) => { if (event.key === "Escape") { setMenuOpen(false); (event.currentTarget.querySelector(".event-action-trigger") as HTMLButtonElement | null)?.focus(); } }}>
        <button type="button" className="event-action-trigger event-action-calendar" aria-expanded={menuOpen} aria-label={labels.calendarLabel(title)} onClick={() => setMenuOpen((open) => !open)}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4M16 3v4M3 10h18M12 13v5M9.5 15.5h5" /></svg>
        </button>
        <div className="event-action-tray">
          <a href={icsPath} aria-label={labels.downloadCalendar} title={labels.downloadCalendar}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m-4-4 4 4 4-4M4 17v3h16v-3" /></svg></a>
          <a href={googleUrl} target="_blank" rel="noopener noreferrer" aria-label={labels.googleCalendar} title={labels.googleCalendar}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4M16 3v4M3 10h18M12 13v5M9.5 15.5h5" /></svg></a>
        </div>
      </div>
    );
  }

  const summaryClass =
    variant === "detail"
      ? "inline-flex min-h-11 cursor-pointer list-none items-center rounded-full border border-line-strong px-4 py-2 text-sm font-medium text-fg-soft transition hover:border-line-gold hover:text-gold-200"
      : "flex min-h-11 cursor-pointer list-none items-center rounded-md px-3 text-sm text-gold-200 hover:bg-gold-400/10";

  const menuClass =
    variant === "detail"
      ? "mt-2 flex flex-wrap gap-2 rounded-xl border border-line bg-surface-2 p-2"
      : "flex flex-wrap gap-1 px-1 pb-1";

  const linkClass = "inline-flex min-h-11 items-center rounded px-2 text-sm text-fg-soft hover:underline";

  return (
    <details className="relative z-10">
      <summary aria-label={labels.calendarLabel(title)} className={summaryClass}>
        {labels.calendar}
      </summary>
      <div className={menuClass}>
        <a href={icsPath} className={linkClass}>
          {labels.downloadCalendar}
        </a>
        <a href={googleUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>
          {labels.googleCalendar}
        </a>
      </div>
    </details>
  );
}
