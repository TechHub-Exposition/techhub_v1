/** Line-icon paths per event type slug (24x24 viewBox), shared by navigation and cover placeholders. */
export const EVENT_TYPE_ICON_PATHS: Record<string, string> = {
  meetups: "M4 5h16v11H8l-4 3z M8 9h8M8 12h5",
  workshops: "M3 7h18v12H3z M8 7V5h8v2 M8 12h8M12 9v6",
  hackathons: "M8 4h8v5a4 4 0 0 1-8 0z M8 6H4v2a4 4 0 0 0 4 4 M16 6h4v2a4 4 0 0 1-4 4 M12 13v4 M8 20h8 M9 17h6",
  conferences: "M4 5h16v11H4z M8 20h8 M12 16v4 M8 10h8",
  "career-fairs": "M4 8h16v12H4z M9 8V5h6v3 M4 12h16 M10 12v2h4v-2",
  webinars: "M4 5h16v12H4z M9 20h6 M12 17v3 M10 9l5 2.5-5 2.5z",
  networking: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M2 19a6 6 0 0 1 12 0 M17 11a3 3 0 1 0-1-5.8 M16 14a5 5 0 0 1 6 5",
  exhibitions: "M4 5h16v14H4z M7 16l4-4 3 3 2-2 3 3 M9 9h.01",
};

/** Generic calendar icon for types without their own. */
const FALLBACK_ICON = "M3 5h18v16H3z M8 3v4M16 3v4M3 10h18";

export function EventTypeIcon({ type, className }: { type: string | null | undefined; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={(type && EVENT_TYPE_ICON_PATHS[type]) || FALLBACK_ICON} />
    </svg>
  );
}
