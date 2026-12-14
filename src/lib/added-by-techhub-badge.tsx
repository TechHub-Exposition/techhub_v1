import { messages } from "@/lib/messages/en";

/**
 * FR-PAGE-6, OI-8: "Added by Techhub" next to a host whose page Techhub set up for a seeded
 * event. `added` must come from pages.added_by_techhub, which only the seed importer sets and any
 * owner change clears; never from display text.
 */
export function AddedByTechhubBadge({ added, className }: { added: boolean; className?: string }) {
  if (!added) return null;
  const m = messages.addedByTechhub;
  return (
    <span
      className={
        className ??
        "inline-flex items-center whitespace-nowrap rounded-full border border-line px-2 py-0.5 text-xs font-medium text-fg-muted"
      }
      title={m.title}
      data-testid="added-by-techhub"
    >
      {m.label}
    </span>
  );
}
