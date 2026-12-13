"use client";

import { useEffect, useRef, useState } from "react";
import { messages } from "@/lib/messages/en";
import { buildEventShareLinks } from "./share";
import { useDismissEventAction } from "./use-dismiss-event-action";

export function EventShareMenu({
  title,
  url,
  variant = "card",
}: {
  title: string;
  url: string;
  variant?: "card" | "detail";
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useDismissEventAction(menuOpen, () => setMenuOpen(false));
  const [status, setStatus] = useState<"ready" | "copied" | "show-link">("ready");
  const statusTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const labels = messages.eventCard;
  const links = buildEventShareLinks(title, url);

  useEffect(() => () => {
    if (statusTimeout.current !== null) clearTimeout(statusTimeout.current);
  }, []);

  function onShareClick() {
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }

    setStatus("ready");
    setMenuOpen(true);
  }

  async function copyLink() {
    if (statusTimeout.current !== null) clearTimeout(statusTimeout.current);
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
      setMenuOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
      statusTimeout.current = setTimeout(() => { setStatus("ready"); statusTimeout.current = null; }, 2500);
    } catch {
      setStatus("show-link");
    }
  }

  if (variant === "card") {
    return (
      <div ref={menuRef} className="event-action" data-open={menuOpen} onKeyDown={(event) => { if (event.key === "Escape") { setMenuOpen(false); (event.currentTarget.querySelector(".event-action-trigger") as HTMLButtonElement | null)?.focus(); } }}>
        <button ref={triggerRef} type="button" className="event-action-trigger" aria-expanded={menuOpen} aria-label={labels.shareLabel(title)} onClick={onShareClick}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4" /></svg>
        </button>
        <div className="event-action-tray">
          <button type="button" onClick={copyLink} aria-label={labels.copyLink} title={labels.copyLink}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="8" y="8" width="11" height="11" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></svg></button>
          <a href={links.whatsapp} target="_blank" rel="noopener noreferrer" aria-label={labels.shareWhatsapp} title={labels.shareWhatsapp}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M20 11.5A8.5 8.5 0 0 1 7.4 19L3 20l1-4.2A8.5 8.5 0 1 1 20 11.5Z" /><path d="M8.5 8.1c.5 3.2 2.4 5.1 5.5 6.2l1.5-1.2 1.5.8c.1 1.1-.8 2-2 2-3.9-.5-7.2-3.7-7.7-7.5 0-1.1.8-1.9 1.8-1.8l.8 1.5-1.4 1Z" /></svg></a>
          <a href={links.linkedin} target="_blank" rel="noopener noreferrer" aria-label={labels.shareLinkedin} title={labels.shareLinkedin}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M7.5 10v7M7.5 7h.01M11 17v-7m0 3a3 3 0 0 1 6 0v4" /></svg></a>
          <a href={links.x} target="_blank" rel="noopener noreferrer" aria-label={labels.shareX} title={labels.shareX}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h4l12 16h-4zM20 4l-6.5 7M4 20l6.5-7" /></svg></a>
        </div>
        <span role="status" className="event-action-status">{status === "copied" ? labels.copied : null}</span>
        {status === "show-link" && <input aria-label={labels.eventLink} className="input min-h-11 w-full text-xs" value={url} readOnly onFocus={(event) => event.currentTarget.select()} />}
      </div>
    );
  }

  const triggerClass =
    variant === "detail"
      ? "inline-flex min-h-11 cursor-pointer items-center rounded-full border border-line-strong px-4 py-2 text-sm font-medium text-fg-soft transition hover:border-line-gold hover:text-gold-200"
      : "inline-flex min-h-11 cursor-pointer items-center rounded-md px-3 text-sm text-gold-200 hover:bg-gold-400/10";

  const menuClass =
    variant === "detail"
      ? "mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-2 p-2"
      : "flex flex-wrap items-center gap-1 px-1 pb-1";

  const itemClass =
    "inline-flex min-h-11 cursor-pointer items-center rounded px-2 text-sm text-fg-soft hover:underline";

  return (
    <div ref={menuRef} className="relative z-10 min-w-0">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={menuOpen}
        aria-label={labels.shareLabel(title)}
        onClick={onShareClick}
        className={triggerClass}
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4" /></svg>
      </button>
      {menuOpen ? (
        <div className={menuClass}>
          <button type="button" onClick={copyLink} className={itemClass}>
            {labels.copyLink}
          </button>
          <a href={links.whatsapp} target="_blank" rel="noopener noreferrer" className={itemClass}>
            {labels.shareWhatsapp}
          </a>
          <a href={links.linkedin} target="_blank" rel="noopener noreferrer" className={itemClass}>
            {labels.shareLinkedin}
          </a>
          <a href={links.x} target="_blank" rel="noopener noreferrer" className={itemClass}>
            {labels.shareX}
          </a>
          {status === "show-link" ? (
            <input
              aria-label={labels.eventLink}
              className="input min-h-11 w-full text-xs"
              value={url}
              readOnly
              onFocus={(event) => event.currentTarget.select()}
            />
          ) : null}
        </div>
      ) : null}
      <span role="status" className="px-2 text-xs text-fg-muted">{status === "copied" ? labels.copied : null}</span>
    </div>
  );
}
