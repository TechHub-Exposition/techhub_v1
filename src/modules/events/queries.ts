import "server-only";
import { createPublicClient } from "@/lib/supabase/public";

export type EventCard = {
  slug: string;
  title: string;
  startsAt: string;
  hostName: string | null;
  hostVerified: boolean;
  autoApproved: boolean;
};

type RawEventRow = {
  slug: string;
  title: string;
  starts_at: string;
  auto_approved: boolean;
  host_page: { name: string; verified: boolean } | null;
  submitter: { display_name: string | null; verified: boolean } | null;
};

/**
 * Reads upcoming approved events via createPublicClient() (cookie-less) so cached public pages
 * render identically for all visitors. Verified tick is derived strictly from pages.verified
 * or profiles.verified (FR-VER-1).
 */
export async function listUpcomingEvents(): Promise<EventCard[]> {
  try {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("events")
      .select(
        "slug, title, starts_at, auto_approved, host_page:pages(name, verified), submitter:profiles!events_submitted_by_fkey(display_name, verified)",
      )
      .eq("status", "approved")
      .is("cancelled_at", null)
      .is("removed_at", null)
      .gte("ends_at", new Date().toISOString())
      .order("starts_at", { ascending: true })
      .limit(20);

    if (error) {
      console.error("listUpcomingEvents rpc failed", error);
      if (process.env.NEXT_PHASE !== "phase-production-build") {
        throw error;
      }
      return [];
    }

    if (!data) return [];

    return (data as unknown as RawEventRow[]).map((row) => {
      const hostName = row.host_page?.name ?? row.submitter?.display_name ?? null;
      const hostVerified = row.host_page
        ? Boolean(row.host_page.verified)
        : Boolean(row.submitter?.verified);

      return {
        slug: row.slug,
        title: row.title,
        startsAt: row.starts_at,
        hostName,
        hostVerified,
        autoApproved: Boolean(row.auto_approved),
      };
    });
  } catch (e) {
    console.error("listUpcomingEvents failed", e);
    if (process.env.NEXT_PHASE !== "phase-production-build") {
      throw e;
    }
    return [];
  }
}
