"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { formatEventDateTimeSlt } from "@/lib/format-slt";
import { messages } from "@/lib/messages/en";
import { institutionFeedAction, markInstitutionSeenAction, type InstitutionFeedEvent } from "./actions";

const m = messages.institutions;

/** Fired on window once the feed section has marked itself seen, so InstitutionBadge can clear. */
export const INSTITUTION_SEEN_EVENT = "techhub:institution-seen";

/**
 * FR-INST-5: "From your institution", fetched client-side (never during SSR) so the home page
 * stays the cookie-less, ISR-cached page AGENTS.md rule 7 requires. Hidden entirely for a
 * logged-out visitor or a user with no upcoming events at their institution.
 */
export function InstitutionFeedSection() {
  const [events, setEvents] = useState<InstitutionFeedEvent[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Logged out: no Server Action request at all (checked locally, no network).
    createBrowserSupabase()
      .auth.getClaims()
      .then(({ data }) => {
        if (cancelled || !data?.claims?.sub) return;
        institutionFeedAction().then((result) => {
          if (cancelled || !result.ok) return;
          setEvents(result.events);
          if (result.unseenCount > 0) {
            markInstitutionSeenAction().then(() => window.dispatchEvent(new Event(INSTITUTION_SEEN_EVENT)));
          }
        });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!events || events.length === 0) return null;

  return (
    <div className="card" data-testid="institution-feed">
      <h2 className="text-xl font-bold text-fg">{m.homeFeedHeading}</h2>
      <ul className="mt-4 flex flex-col gap-2">
        {events.map((e) => (
          <li key={e.slug} className="flex items-center justify-between gap-3">
            <Link href={`/e/${e.slug}`} className="font-medium text-fg hover:text-gold-200">
              {e.title}
            </Link>
            <span className="text-sm text-fg-muted">{formatEventDateTimeSlt(e.startsAt)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
