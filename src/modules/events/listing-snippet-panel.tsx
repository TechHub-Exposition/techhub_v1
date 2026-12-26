"use client";

import { useState } from "react";
import { messages } from "@/lib/messages/en";
import { listingSnippets, type ListingKind, type ListingSnippet } from "./listing-snippet";

const m = messages.listingSnippet;

/** FR-SEO-13: copyable "Listed on Techhub" link. Offer it only for approved listings: the URL must resolve. */
export function ListingSnippetPanel({ kind, slug, name }: { kind: ListingKind; slug: string; name: string }) {
  const [copied, setCopied] = useState<ListingSnippet["id"] | null>(null);
  // Clipboard access can be refused; then the code is shown for copying by hand.
  const [manual, setManual] = useState<ListingSnippet | null>(null);

  async function copy(snippet: ListingSnippet) {
    try {
      await navigator.clipboard.writeText(snippet.code);
      setManual(null);
      setCopied(snippet.id);
    } catch {
      setCopied(null);
      setManual(snippet);
    }
  }

  return (
    <details className="text-sm" data-testid="listing-snippet">
      <summary className="nav-link !px-0" aria-label={m.summaryLabel(name)}>{m.heading}</summary>
      <div className="mt-2 flex flex-col gap-3">
        <p className="text-fg-muted">{m.help[kind]}</p>
        <div className="flex flex-wrap gap-2">
          {listingSnippets(kind, slug).map((snippet) => (
            <button key={snippet.id} type="button" className="btn-secondary" onClick={() => copy(snippet)}>
              {m.copy[snippet.id]}
            </button>
          ))}
        </div>
        {manual ? (
          <textarea readOnly rows={4} className="input w-full text-xs" aria-label={m.manual} value={manual.code} onFocus={(event) => event.currentTarget.select()} />
        ) : null}
        <p role="status" className="text-xs text-fg-muted">{copied ? m.copied[copied] : manual ? m.manual : null}</p>
      </div>
    </details>
  );
}
