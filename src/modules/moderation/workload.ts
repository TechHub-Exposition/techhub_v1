import "server-only";
import { createUserClient } from "@/lib/supabase/server";

// RLS scopes all three counts. Only request these after the admin queue RPC succeeds.
export async function getQueueCounts() {
  const db = await createUserClient();
  const options = { count: "exact", head: true } as const;
  const [pages, organisers, reports] = await Promise.all([
    db.from("pages").select("id", options).eq("status", "pending"),
    db.from("organiser_requests").select("id", options).eq("status", "open"),
    db.from("reports").select("id", options).eq("status", "open"),
  ]);
  function read(name: string, result: typeof pages) {
    if (result.error) {
      console.error("Admin workload unavailable", name, result.error.code);
      return null;
    }
    return result.count;
  }
  return { pages: read("pages", pages), organisers: read("organisers", organisers), reports: read("reports", reports) };
}
