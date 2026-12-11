"use client";

import { useState } from "react";
import { messages } from "@/lib/messages/en";
import { buildEventShareLinks } from "./share";

function shouldUseNativeShare(): boolean {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
    return false;
  }
  const coarsePointer = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  const mobileUa = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  return coarsePointer || mobileUa;
}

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
  const [status, setStatus] = useState<"ready" | "copied" | "show-link">("ready");
  const labels = messages.eventCard;
  const links = buildEventShareLinks(title, url);

  async function onShareClick() {
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }

    if (shouldUseNativeShare()) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }

    setStatus("ready");
    setMenuOpen(true);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      setStatus("show-link");
    }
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
    <div className="relative z-10 min-w-0">
      <button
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
          <span role="status" className="px-2 text-xs text-fg-muted">
            {status === "copied" ? labels.copied : null}
          </span>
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
    </div>
  );
}
