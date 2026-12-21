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
  institutionId: string | null;
  showInstitution: boolean;
  /** The caller's latest open "Other, request it" name (FR-INST-3), shown until an admin decides. */
  pendingInstitution: string | null;
  showGoing: boolean;
  showInterested: boolean;
  notifyReminders: boolean;
};

export type Option = { slug: string; name: string };
export type InstitutionOption = { id: string; name: string };

/** Owner-only read: RLS on profile_private returns the caller's row and nobody else's (FR-PRO-6). */
export async function getMyProfile(userId: string): Promise<MyProfile | null> {
  const supabase = await createUserClient();
  const [{ data: p, error: pErr }, { data: pp, error: ppErr }, { data: req, error: reqErr }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, handle, display_name, avatar_url, role, bio, organisation, links, onboarded_at")
      .eq("id", userId)
      .maybeSingle(),
    supabase
      .from("profile_private")
      .select("city, interests, institution_id, show_institution, show_going, show_interested, notify_reminders")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("institution_requests")
      .select("name")
      .eq("user_id", userId)
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (pErr) throw new Error(`profiles read failed: ${pErr.code ?? pErr.message}`);
  if (ppErr) throw new Error(`profile_private read failed: ${ppErr.code ?? ppErr.message}`);
  if (reqErr) throw new Error(`institution_requests read failed: ${reqErr.code ?? reqErr.message}`);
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
    institutionId: pp?.institution_id ?? null,
    showInstitution: pp?.show_institution ?? false,
    pendingInstitution: req?.name ?? null,
    showGoing: pp?.show_going ?? false,
    showInterested: pp?.show_interested ?? false,
    notifyReminders: pp?.notify_reminders ?? true,
  };
}

export type ProfileOptions = { topics: Option[]; cities: Option[]; institutions: InstitutionOption[] };

/** Topics, cities and institutions (FR-INST-1) for the pickers. Public lookup tables. */
export async function getProfileOptions(): Promise<ProfileOptions> {
  const supabase = await createUserClient();
  const [topics, cities, institutions] = await Promise.all([
    supabase.from("topics").select("slug, name").order("sort").order("name"),
    supabase.from("cities").select("slug, name").order("sort").order("name"),
    supabase.from("institutions").select("id, name, short_name").order("name"),
  ]);
  if (topics.error || cities.error || institutions.error) throw new Error("lookup read failed");
  return {
    topics: topics.data ?? [],
    cities: cities.data ?? [],
    institutions: (institutions.data ?? []).map((i) => ({
      id: i.id,
      name: i.short_name && !i.name.includes(i.short_name) ? `${i.name} (${i.short_name})` : i.name,
    })),
  };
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
