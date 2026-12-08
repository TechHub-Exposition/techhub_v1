"use client";

import { useState } from "react";
import { messages } from "@/lib/messages/en";

export function EventCardShare({ title, url }: { title: string; url: string }) {
  const [status, setStatus] = useState<"ready" | "copied" | "show-link">("ready");
  const labels = messages.eventCard;

  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        setStatus("ready");
        return;
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
    }

    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      setStatus("show-link");
    }
  }

  return (
    <div className="relative z-10 min-w-0">
      <button
        type="button"
        aria-label={labels.shareLabel(title)}
        onClick={share}
        className="inline-flex min-h-11 cursor-pointer items-center rounded-md px-3 text-sm text-gold-200 hover:bg-gold-400/10"
      >
        {labels.share}
      </button>
      <span role="status" className="ml-1 text-xs text-fg-muted">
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
  );
}
