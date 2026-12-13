"use client";

import { useRef, type ReactNode } from "react";
import { messages } from "@/lib/messages/en";

export function LegalDialogLink({ href, title, children }: { href: string; title: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);

  return (
    <>
      <a href={href} onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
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
        <div className="legal-dialog-content">{children}</div>
      </dialog>
    </>
  );
}
