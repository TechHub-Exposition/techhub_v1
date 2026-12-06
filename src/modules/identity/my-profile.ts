import "server-only";
import { createUserClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-next";
import type { ProfileRole } from "./profile-schema";

/** The caller's own profile for /me and onboarding. Dynamic routes only (reads the session). */
export type MyProfile = {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  role: ProfileRole | null;
  bio: string | null;
  organisation: string | null;
  links: { linkedin?: string; github?: string; website?: string };
  onboarded: boolean;
  city: string | null;
  interests: string[];
  showGoing: boolean;
};

export type Option = { slug: string; name: string };

/** Owner-only read: RLS on profile_private returns the caller's row and nobody else's (FR-PRO-6). */
export async function getMyProfile(userId: string): Promise<MyProfile | null> {
  const supabase = await createUserClient();
  const [{ data: p, error: pErr }, { data: pp, error: ppErr }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, handle, display_name, avatar_url, role, bio, organisation, links, onboarded_at")
      .eq("id", userId)
      .maybeSingle(),
    supabase.from("profile_private").select("city, interests, show_going").eq("user_id", userId).maybeSingle(),
  ]);
  if (pErr) throw new Error(`profiles read failed: ${pErr.code ?? pErr.message}`);
  if (ppErr) throw new Error(`profile_private read failed: ${ppErr.code ?? ppErr.message}`);
  if (!p) return null;
  return {
    id: p.id,
    handle: p.handle,
    displayName: p.display_name,
    avatarUrl: p.avatar_url,
    role: p.role,
    bio: p.bio,
    organisation: p.organisation,
    links: (p.links ?? {}) as MyProfile["links"],
    onboarded: p.onboarded_at != null,
    city: pp?.city ?? null,
    interests: pp?.interests ?? [],
    showGoing: pp?.show_going ?? false,
  };
}

/** Topics and cities for the pickers. Public lookup tables. */
export async function getProfileOptions(): Promise<{ topics: Option[]; cities: Option[] }> {
  const supabase = await createUserClient();
  const [topics, cities] = await Promise.all([
    supabase.from("topics").select("slug, name").order("sort").order("name"),
    supabase.from("cities").select("slug, name").order("sort").order("name"),
  ]);
  if (topics.error || cities.error) throw new Error("lookup read failed");
  return { topics: topics.data ?? [], cities: cities.data ?? [] };
}

export function onboardingPath(next: string): string {
  return `/me/onboarding?next=${encodeURIComponent(safeNextPath(next))}`;
}

/**
 * FR-PRO-3: where to send a user right after login. First login (not onboarded yet) goes to the
 * onboarding screen, which then continues to `next`. Any read failure falls through to `next`:
 * onboarding must never block login.
 */
export async function postLoginPath(
  supabase: Awaited<ReturnType<typeof createUserClient>>,
  next: string,
): Promise<string> {
  const safe = safeNextPath(next);
  if (safe.startsWith("/me/onboarding")) return safe;
  // The client that just exchanged the code: it holds the new session in memory.
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) return safe;
  const { data } = await supabase.from("profiles").select("onboarded_at").eq("id", uid).maybeSingle();
  return data && data.onboarded_at == null ? onboardingPath(safe) : safe;
}
