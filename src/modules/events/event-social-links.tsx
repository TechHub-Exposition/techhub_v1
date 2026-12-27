import type { ReactNode } from "react";
import { messages } from "@/lib/messages/en";
import { isSafeHttpsUrl } from "@/lib/safe-url";
import { EVENT_SOCIAL_KEYS, type EventLinks, type EventSocialKey } from "./field-rules";

// Simple stroked glyphs in the FactIcon style; GitHub is Feather's (MIT).
const ICONS: Record<EventSocialKey, ReactNode> = {
  linkedin: <><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M8 10.5V17M8 7.5v.01M12 17v-6.5M12 13.5a3 3 0 0 1 6 0V17" /></>,
  facebook: <path d="M15 3.5h-2a4 4 0 0 0-4 4V21M6.5 11h8" />,
  instagram: <><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><path d="M17.5 6.5v.01" /></>,
  x: <path d="M4 4h4.5L20 20h-4.5zM19.5 4l-6.6 7.3M4.5 20l6.6-7.3" />,
  youtube: <><rect x="2" y="5" width="20" height="14" rx="4" /><path d="m10 9 5 3-5 3z" /></>,
  github: <path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22" />,
};

export function SocialIcon({ network, className }: { network: EventSocialKey; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {ICONS[network]}
    </svg>
  );
}

/** The organiser's social media for this event. Renders nothing when none are set. */
export function EventSocialLinksRow({ links }: { links: EventLinks }) {
  const items = EVENT_SOCIAL_KEYS.flatMap((key) => {
    const url = links[key];
    return isSafeHttpsUrl(url) ? [{ key, url }] : [];
  });
  if (items.length === 0) return null;
  return (
    <ul className="event-social-links" aria-label={messages.eventDetail.socialLinksLabel} data-testid="event-social-links">
      {items.map(({ key, url }) => {
        const name = messages.eventSocial.networks[key];
        return (
          <li key={key}>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer nofollow ugc"
              className="event-social-link"
              aria-label={messages.eventDetail.socialLinkAria(name)}
              title={name}
            >
              <SocialIcon network={key} />
            </a>
          </li>
        );
      })}
    </ul>
  );
}
