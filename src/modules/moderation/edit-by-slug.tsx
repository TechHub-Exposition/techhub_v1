"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { messages } from "@/lib/messages/en";

const m = messages.admin;

// Inlined rather than imported from @/modules/events: that barrel also re-exports server-only
// query code, which breaks the client bundle for this "use client" component.
const eventEditPath = (slug: string) => `/me/events/${slug}/edit`;

/**
 * FR-ADM-4 (#108): the entry point to edit any event, not only the admin's own or one currently
 * in the pending queue. `/me/events/[slug]/edit` already accepts any slug for an admin (RLS
 * covers it); this is just a way to get there without already knowing the exact URL.
 */
export function EditEventBySlug() {
  const router = useRouter();
  const [slug, setSlug] = useState("");

  return (
    <form
      className="card flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = slug.trim();
        if (trimmed) router.push(eventEditPath(trimmed));
      }}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="edit-by-slug" className="text-sm font-semibold text-fg">
          {m.editBySlugLabel}
        </label>
        <input
          id="edit-by-slug"
          className="input"
          placeholder={m.editBySlugPlaceholder}
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
        />
        <p className="text-xs text-fg-muted">{m.editBySlugHelp}</p>
      </div>
      <button type="submit" className="btn-secondary">
        {m.editBySlugButton}
      </button>
    </form>
  );
}
