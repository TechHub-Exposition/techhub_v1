/** Pure list helpers shared by the profile and submissions queries. Unit-tested. */

export type HostedEvent = {
  slug: string;
  title: string;
  startsAt: string;
  endsAt: string;
  city: string | null;
  mode: string;
};

/** FR-PRO-1: upcoming first (soonest first), then past (most recent first). */
export function splitUpcomingPast(events: HostedEvent[], now: Date): { upcoming: HostedEvent[]; past: HostedEvent[] } {
  const t = now.getTime();
  const upcoming = events.filter((e) => Date.parse(e.endsAt) >= t).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const past = events.filter((e) => Date.parse(e.endsAt) < t).sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  return { upcoming, past };
}

export type SubmissionStatus = "pending" | "approved" | "rejected" | "cancelled" | "removed";

/**
 * FR-AUTH-7 status for the submitter. Cancelled events keep status 'approved' with cancelled_at;
 * events unpublished for abuse go back to 'pending' with removed_at (FR-SEO-10), so check those first.
 */
export function submissionStatus(row: {
  status: string;
  cancelled_at: string | null;
  removed_at: string | null;
}): SubmissionStatus {
  if (row.removed_at) return "removed";
  if (row.cancelled_at) return "cancelled";
  if (row.status === "approved" || row.status === "rejected") return row.status;
  return "pending";
}
