import type { notificationIconGroup } from "./notification-kind";

const PATHS: Record<ReturnType<typeof notificationIconGroup>, string> = {
  event: "M4 5h16v11H8l-4 3z M8 9h8M8 12h5",
  page: "M3 4h18v16H3z M3 9h18M8 13h8M8 16h5",
  person: "M12 8a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M5.5 21a6.5 6.5 0 0 1 13 0",
  comment: "M4 5h16v11H9l-5 4z",
};

/** Inline SVG kind badges (not emoji, per #205's mockup note). */
export function NotificationIcon({ group, className = "notif-row-icon-svg" }: { group: ReturnType<typeof notificationIconGroup>; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[group]} />
    </svg>
  );
}
