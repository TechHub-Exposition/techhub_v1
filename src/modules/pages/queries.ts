import "server-only";
import { createPublicClient } from "@/lib/supabase/public";
import { createUserClient } from "@/lib/supabase/server";

export type PublicPageVerification = {
  id: string;
  handle: string;
  name: string;
  verified: boolean;
};

export type ReconfirmVerificationPage = {
  id: string;
  handle: string;
  name: string;
  owner_id: string;
  owner_handle: string | null;
  updated_at: string;
};

type AdminListPagesRow = {
  page: {
    id: string;
    handle: string;
    name: string;
    owner_id: string;
    updated_at: string;
  };
  owner_handle: string | null;
};

export type PageDetail = {
  id: string;
  handle: string;
  name: string;
  type: "university_club" | "company" | "community" | "event_series";
  description: string;
  logo_path: string | null;
  links: Record<string, string>;
  contact_email: string | null;
  city: string | null;
  status: "pending" | "approved" | "rejected";
  verified: boolean;
  institution: { name: string; slug: string } | null;
  city_row: { name: string } | null;
};

const PAGE_DETAIL_SELECT =
  "id, handle, name, type, description, logo_path, links, contact_email, city, status, verified, institution:institutions(name, slug), city_row:cities(name)";

/**
 * FR-PAGE-1: a page's full public profile (approved only), using the cookie-less client so the
 * route stays ISR-cacheable (AGENTS.md rule 7).
 */
export async function getPublicPage(handle: string): Promise<PageDetail | null> {
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("pages")
    .select(PAGE_DETAIL_SELECT)
    .eq("handle", handle.toLowerCase())
    .eq("status", "approved")
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return data as unknown as PageDetail;
}

/**
 * FR-PAGE-1: the same profile for its owner or an admin even while pending/rejected (RLS already
 * scopes this - pages_read allows status <> 'approved' only for owner_id/is_admin()). Dynamic
 * routes only: reads the session.
 */
export async function getRestrictedPage(handle: string): Promise<PageDetail | null> {
  const supabase = await createUserClient();
  const { data, error } = await supabase
    .from("pages")
    .select(PAGE_DETAIL_SELECT)
    .eq("handle", handle.toLowerCase())
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return data as unknown as PageDetail;
}

/**
 * Reads a public page's verification state using the cookie-less client (safe for ISR).
 */
export async function getPageVerificationStatus(
  handle: string,
): Promise<PublicPageVerification | null> {
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("pages")
    .select("id, handle, name, verified")
    .eq("handle", handle.toLowerCase())
    .eq("status", "approved")
    .maybeSingle();

  if (error || !data) return null;
  return data;
}

/**
 * FR-VER-4: Lists pages whose verification was cleared on ownership transfer and need
 * admin re-confirmation ("Re-confirm verification" queue) via admin_list_pages RPC.
 */
export async function listPagesNeedingReconfirmation(): Promise<
  ReconfirmVerificationPage[]
> {
  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) return [];

  const { data, error } = await supabase.rpc("admin_list_pages", {
    p_status: "reconfirm",
  });

  if (error || !data) return [];

  return (data as AdminListPagesRow[]).map((row) => ({
    id: row.page.id,
    handle: row.page.handle,
    name: row.page.name,
    owner_id: row.page.owner_id,
    owner_handle: row.owner_handle,
    updated_at: row.page.updated_at,
  }));
}

export type MyPage = { id: string; handle: string; name: string };

/**
 * Pages the signed-in user owns (public.my_pages(); owner_id itself is not readable through the
 * API). Dynamic routes only: reads the session.
 */
export async function listMyPages(): Promise<MyPage[]> {
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("my_pages").select("id, handle, name");
  if (error || !data) return [];
  return (Array.isArray(data) ? data : [data]) as MyPage[];
}

export type MyPageWithStatus = MyPage & { status: "pending" | "approved" | "rejected" };

/** FR-PAGE-2 (#31): the owner's own pages list on /me/pages, status included. */
export async function listMyPagesWithStatus(): Promise<MyPageWithStatus[]> {
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("my_pages").select("id, handle, name, status");
  if (error || !data) return [];
  return (Array.isArray(data) ? data : [data]) as MyPageWithStatus[];
}
