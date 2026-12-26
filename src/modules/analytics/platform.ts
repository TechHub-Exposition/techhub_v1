import "server-only";
import { z } from "zod";
import { createUserClient } from "@/lib/supabase/server";

/**
 * Platform totals for /admin/analytics (SRS FR-ADM-15): accounts, pages, events, engagement.
 * One RPC per view, authorized in Postgres (admin_platform_stats calls private.require_admin).
 */
const n = z.number().int().nonnegative();

const platformStatsSchema = z.object({
  accounts: z.object({
    total: n,
    new_30d: n,
    active_30d: n,
    student: n,
    organiser: n,
    professional: n,
    other: n,
    undisclosed: n,
    setup_unfinished: n,
  }),
  roles: z.object({ admins: n, approved_organisers: n }),
  pages: z.object({
    total: n,
    approved: n,
    pending: n,
    rejected: n,
    verified: n,
    university_club: n,
    company: n,
    community: n,
    event_series: n,
  }),
  page_team: z.object({ owners: n, admins: n }),
  events: z.object({ total: n, upcoming: n, held: n, cancelled: n, pending: n, rejected: n, removed: n }),
  engagement: z.object({ interested: n, going: n, comments: n, follows: n }),
});

export type PlatformStats = z.infer<typeof platformStatsSchema>;

/** Null when the numbers can't be read: the page says so instead of showing zeros. */
export async function getPlatformStats(): Promise<PlatformStats | null> {
  const db = await createUserClient();
  const { data, error } = await db.rpc("admin_platform_stats");
  if (error) {
    console.error("analytics: admin_platform_stats failed", error.code);
    return null;
  }
  const parsed = platformStatsSchema.safeParse(data);
  if (!parsed.success) {
    console.error("analytics: unexpected admin_platform_stats shape", parsed.error.issues[0]?.path.join("."));
    return null;
  }
  return parsed.data;
}
