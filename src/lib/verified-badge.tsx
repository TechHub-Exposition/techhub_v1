import { messages } from "@/lib/messages/en";

export type VerifiedBadgeProps = {
  /** Must come from profiles.verified or pages.verified; never from display text (FR-VER-1). */
  verified: boolean;
  className?: string;
};

/**
 * Renders the verified tick only when `verified` is strictly true.
 * A page or profile name containing "✓" shows no tick unless backed by the verified flag.
 */
export function VerifiedBadge({ verified, className }: VerifiedBadgeProps) {
  if (!verified) return null;

  return (
    <span
      className={
        className ??
        "inline-flex items-center justify-center rounded-full bg-amber-400/20 px-1.5 py-0.5 text-xs font-semibold text-amber-300"
      }
      aria-label={messages.verification.badgeLabel}
      title={messages.verification.badgeTitle}
      data-testid="verified-badge"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        fill="currentColor"
        className="h-3.5 w-3.5"
      >
        <path
          fillRule="evenodd"
          d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm3.03 5.28a.75.75 0 0 0-1.06-1.06L7.25 8.44 6.03 7.22a.75.75 0 0 0-1.06 1.06l1.75 1.75a.75.75 0 0 0 1.06 0l3.25-3.25Z"
          clipRule="evenodd"
        />
      </svg>
    </span>
  );
}
