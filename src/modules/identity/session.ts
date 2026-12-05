import "server-only";
import { createUserClient } from "@/lib/supabase/server";

export type CurrentUser = { id: string; email: string | null; name: string | null };

/**
 * Verified current user for dynamic routes. Uses getClaims(), which verifies the JWT; never
 * getSession() for anything that decides access (threat model 2.2). Calling this makes the route
 * dynamic: never call it from a cached public page.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const supabase = await createUserClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  const claims = data.claims;
  const meta = (claims.user_metadata ?? {}) as Record<string, unknown>;
  return {
    id: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
    // Display only. user_metadata is user-writable: never use it for authorization (SEC-2).
    name: typeof meta.full_name === "string" ? meta.full_name : null,
  };
}

/** The caller's own handle, for links to their public profile. Dynamic routes only. */
export async function getMyHandle(userId: string): Promise<string | null> {
  const supabase = await createUserClient();
  const { data } = await supabase.from("profiles").select("handle").eq("id", userId).maybeSingle();
  return typeof data?.handle === "string" ? data.handle : null;
}
