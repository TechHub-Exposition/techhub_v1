import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env";

/**
 * User-scoped Supabase client for DYNAMIC routes only (Server Actions, /me, /submit, /admin,
 * /auth). It reads the session cookie, so any page that calls it must never be cached (SEC-14).
 *
 * Authorization is enforced by RLS with the user's JWT. For an auth decision in Next.js code use
 * `supabase.auth.getClaims()` (verifies the JWT), never `getSession()`.
 */
export async function createUserClient() {
  const cookieStore = await cookies();
  const env = publicEnv();
  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component, where cookies are read-only. The middleware has
          // already refreshed the session for dynamic routes, so this is safe to ignore.
        }
      },
    },
  });
}
