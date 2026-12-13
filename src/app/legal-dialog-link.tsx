"use client";

import dynamic from "next/dynamic";
import { useRef, useState, useTransition } from "react";
import { messages } from "@/lib/messages/en";

// #151: the legal texts used to be server-rendered into every page's footer, which parsed three
// markdown documents on every SSR and ISR render (about a quarter of the CPU of a dynamic page on
// Workers Free) and added ~20 KB to every response. They now load in the browser, on first open.
// Without JavaScript the link still goes to the static /privacy, /terms or /guidelines page.
const SafeMarkdown = dynamic(() => import("@/lib/safe-markdown").then((m) => m.SafeMarkdown));

const LEGAL_MARKDOWN = {
  privacy: messages.legal.privacyMd,
  terms: messages.legal.termsMd,
  guidelines: messages.legal.guidelinesMd,
} as const;

export function LegalDialogLink({ href, title, doc }: { href: string; title: string; doc: keyof typeof LEGAL_MARKDOWN }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(false);
  const [, startTransition] = useTransition();

  return (
    <>
      <a href={href} onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        startTransition(() => setOpened(true));
        dialog.current?.showModal();
      }}>{title}</a>
      <dialog ref={dialog} className="legal-dialog" aria-label={title} onClick={(event) => {
        if (event.target === event.currentTarget) dialog.current?.close();
      }}>
        <div className="legal-dialog-header">
          <h2>{title}</h2>
          <a href={href} aria-label={`${messages.legal.closeDialog}: ${title}`} onClick={(event) => {
            event.preventDefault();
            dialog.current?.close();
          }}>×</a>
        </div>
        <div className="legal-dialog-content">{opened && <SafeMarkdown content={LEGAL_MARKDOWN[doc]} />}</div>
      </dialog>
    </>
  );
}
