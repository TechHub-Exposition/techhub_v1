"use client";
import { useEffect, useState } from "react";
import { institutionFeedAction } from "./actions";
import { INSTITUTION_SEEN_EVENT } from "./institution-feed-section";

/**
 * FR-INST-5: unseen-count badge next to the Home link. Fetched client-side so the root layout
 * stays free of cookies/session - see InstitutionFeedSection, which clears the count once the
 * user actually views the home feed section.
 */
export function InstitutionBadge() {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    institutionFeedAction().then((result) => {
      if (!cancelled && result.ok) setCount(result.unseenCount);
    });
    const onSeen = () => setCount(0);
    window.addEventListener(INSTITUTION_SEEN_EVENT, onSeen);
    return () => {
      cancelled = true;
      window.removeEventListener(INSTITUTION_SEEN_EVENT, onSeen);
    };
  }, []);

  if (count === 0) return null;

  return (
    <span className="chip-active ml-1.5 !px-2 !py-0" data-testid="institution-badge">
      {count}
    </span>
  );
}
