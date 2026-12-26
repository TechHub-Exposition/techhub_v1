"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { messages } from "@/lib/messages/en";
import { clearReactionAction } from "./actions";

const m = messages.reactions;

/** FR-RX-6: takes an event off the caller's saved list by clearing their reaction (FR-RX-1). */
export function RemoveReactionButton({ eventId, title }: { eventId: string; title: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  function remove() {
    setError("");
    startTransition(async () => {
      const result = await clearReactionAction({ eventId }).catch(() => null);
      if (!result?.ok) return setError(result?.error ?? messages.errors.generic);
      router.refresh();
    });
  }

  return (
    <>
      <button type="button" className="saved-remove" disabled={pending} onClick={remove} aria-label={m.removeLabel(title)}>
        {pending ? m.removing : m.remove}
      </button>
      {error && <span role="alert" className="text-sm text-danger">{error}</span>}
    </>
  );
}
