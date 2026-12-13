import "server-only";
import { createPublicClient } from "@/lib/supabase/public";
import { createUserClient } from "@/lib/supabase/server";
import { splitUpcomingPast, submissionStatus, type HostedEvent, type SubmissionStatus } from "./lists";

/** Enough for any T1 profile; a page of past events can come later if someone hosts more. */
const HOSTED_LIMIT = 100;
const PAGE_HOSTED_LIMIT = 25;

export type HostedEvents = { total: number; upcoming: HostedEvent[]; past: HostedEvent[] };

/**
 * FR-PRO-1: a user's public, approved events for /u/[handle]. Cookie-less client, so the page can
 * be ISR-cached (SEC-14); RLS already hides non-approved rows from anon, and the filters also drop
 * cancelled and removed events, so pending, rejected and cancelled submissions never appear.
 */
export async function listHostedEvents(userId: string, now = new Date()): Promise<HostedEvents> {
  const { data, error, count } = await createPublicClient()
    .from("events")
    .select("slug, title, starts_at, ends_at, mode, city:cities(name)", { count: "exact" })
    .eq("submitted_by", userId)
    .eq("status", "approved")
    .is("cancelled_at", null)
    .is("removed_at", null)
    .order("starts_at", { ascending: false })
    .limit(HOSTED_LIMIT);
  if (error) throw new Error(`listHostedEvents failed: ${error.code ?? error.message}`);

  const events: HostedEvent[] = (data ?? []).map((r) => ({
    slug: r.slug,
    title: r.title,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    city: (r.city as unknown as { name: string } | null)?.name ?? null,
    mode: r.mode,
  }));
  return { total: count ?? events.length, ...splitUpcomingPast(events, now) };
}

/** Keep the organisation page light and give ended events their own result limit. */
export async function listPageHostedEvents(pageId: string) {
  const db = createPublicClient();
  const now = new Date().toISOString();
  const byHost = () => db.from("events")
    .select("slug, title, starts_at")
    .eq("host_page_id", pageId)
    .eq("status", "approved")
    .is("cancelled_at", null)
    .is("removed_at", null);
  const [upcoming, past] = await Promise.all([
    byHost().gt("ends_at", now).order("starts_at").order("slug").limit(PAGE_HOSTED_LIMIT),
    byHost().lte("ends_at", now).order("starts_at", { ascending: false }).order("slug").limit(PAGE_HOSTED_LIMIT),
  ]);
  const error = upcoming.error ?? past.error;
  if (error) throw new Error(`listPageHostedEvents failed: ${error.code}`);
  return { upcoming: upcoming.data ?? [], past: past.data ?? [] };
}

export type Submission = {
  id: string;
  slug: string;
  title: string;
  startsAt: string;
  submittedAt: string;
  status: SubmissionStatus;
  /** Admin's reason for a rejection or removal. event_review RLS (can_edit_event) limits who reads it. */
  reason: string | null;
};

/**
 * FR-AUTH-7: the caller's own submissions for /me/submissions. User-scoped client, so call it only
 * from a dynamic route. `userId` must come from getClaims() (getCurrentUser), never from input.
 * The explicit submitted_by filter matters: RLS also shows page owners their pages' events.
 */
export async function listMySubmissions(userId: string): Promise<Submission[]> {
  const supabase = await createUserClient();
  const { data, error } = await supabase
    .from("events")
    .select("id, slug, title, starts_at, created_at, status, cancelled_at, removed_at, review:event_review(rejection_reason, unpublish_reason)")
    .eq("submitted_by", userId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`listMySubmissions failed: ${error.code ?? error.message}`);

  return (data ?? []).map((r) => {
    const status = submissionStatus(r);
    // event_review is 1:1 with events (its PK is the FK), so PostgREST embeds an object or null.
    const review = r.review as unknown as { rejection_reason: string | null; unpublish_reason: string | null } | null;
    return {
      id: r.id,
      slug: r.slug,
      title: r.title,
      startsAt: r.starts_at,
      submittedAt: r.created_at,
      status,
      reason:
        status === "rejected" ? (review?.rejection_reason ?? null) : status === "removed" ? (review?.unpublish_reason ?? null) : null,
    };
  });
}
