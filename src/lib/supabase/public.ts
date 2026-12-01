import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

/**
 * Anonymous, cookie-less Supabase client for CACHED public pages (feed, event, landing, page).
 * It never sees a session, so its output is identical for every visitor and safe to store in the
 * ISR cache (NFR-PERF-3, SEC-14). RLS applies exactly as for an anonymous REST call.
 */
export function createPublicClient() {
  const env = publicEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
