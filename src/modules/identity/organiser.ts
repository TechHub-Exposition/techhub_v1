import "server-only";
import { createUserClient } from "@/lib/supabase/server";

export type PublishingRights = { isAdmin: boolean; isOrganiser: boolean };

/**
 * FR-ORG-3: may the caller create pages (admin or organiser)? UX gate for /submit, /me/pages and
 * friends. The pages/events triggers and policies decide; this only picks what to render.
 * Dynamic routes only (reads the session).
 */
export async function getPublishingRights(): Promise<PublishingRights> {
  const supabase = await createUserClient();
  const { data, error } = await supabase
    .rpc("my_publishing_rights")
    .maybeSingle<{ is_admin: boolean; is_organiser: boolean }>();
  if (error || !data) return { isAdmin: false, isOrganiser: false };
  return { isAdmin: data.is_admin === true, isOrganiser: data.is_organiser === true };
}

export type MyOrganiserRequest = {
  id: string;
  orgName: string;
  status: "open" | "approved" | "declined";
  declineReason: string | null;
  createdAt: string;
};

/** The caller's most recent organiser request (RLS returns only their own), or null. */
export async function getMyOrganiserRequest(): Promise<MyOrganiserRequest | null> {
  const supabase = await createUserClient();
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) return null;
  const { data } = await supabase
    .from("organiser_requests")
    .select("id, org_name, status, decline_reason, created_at")
    .eq("user_id", uid)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  return {
    id: data.id,
    orgName: data.org_name,
    status: data.status as MyOrganiserRequest["status"],
    declineReason: data.decline_reason,
    createdAt: data.created_at,
  };
}

export type OrganiserRequestRow = {
  id: string;
  userId: string;
  handle: string;
  displayName: string;
  orgName: string;
  orgRole: string;
  link: string | null;
  createdAt: string;
};

export type OrganiserRow = { userId: string; handle: string; displayName: string; grantedAt: string };

type RequestDbRow = {
  id: string; user_id: string; handle: string; display_name: string; org_name: string; org_role: string;
  link: string | null; created_at: string;
};
type OrganiserDbRow = { user_id: string; handle: string; display_name: string; granted_at: string };

/** FR-ORG-4: the admin queue. The RPC refuses non-admins. */
export async function listOpenOrganiserRequests(): Promise<OrganiserRequestRow[]> {
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("admin_list_organiser_requests", { p_status: "open" });
  if (error) throw new Error(`organiser requests read failed: ${error.code ?? error.message}`);
  return ((data ?? []) as RequestDbRow[]).map((r) => ({
    id: r.id,
    userId: r.user_id,
    handle: r.handle,
    displayName: r.display_name,
    orgName: r.org_name,
    orgRole: r.org_role,
    link: r.link,
    createdAt: r.created_at,
  }));
}

export async function listOrganisers(): Promise<OrganiserRow[]> {
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("admin_list_organisers");
  if (error) throw new Error(`organisers read failed: ${error.code ?? error.message}`);
  return ((data ?? []) as OrganiserDbRow[]).map((r) => ({
    userId: r.user_id,
    handle: r.handle,
    displayName: r.display_name,
    grantedAt: r.granted_at,
  }));
}
