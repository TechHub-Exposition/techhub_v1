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
  owner_handle: string | null;
  updated_at: string;
};

type AdminListPagesRow = {
  page: {
    id: string;
    handle: string;
    name: string;
    updated_at: string;
  };
  owner_handle: string | null;
};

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
    owner_handle: row.owner_handle,
    updated_at: row.page.updated_at,
  }));
}

export type MyPage = { id: string; handle: string; name: string; type: string };

/**
 * Pages the signed-in user is a member of (public.my_pages()). Dynamic routes only: reads the session.
 */
export async function listMyPages(): Promise<MyPage[]> {
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("my_pages").select("id, handle, name, type");
  if (error || !data) return [];
  return (Array.isArray(data) ? data : [data]) as MyPage[];
}

export type PageMember = {
  user_id: string;
  handle: string | null;
  display_name: string | null;
  role: "owner" | "admin";
  created_at: string;
};

export type PageManageInfo = {
  id: string;
  handle: string;
  name: string;
  type: string;
  myRole: "owner" | "admin";
  members: PageMember[];
};

/** FR-PAGE-7: Load a page and its members for /me/pages/[handle] if caller is a member. */
export async function getPageManageInfo(handle: string): Promise<PageManageInfo | null> {
  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (authError || !userId) return null;

  const { data: myPages } = await supabase.rpc("my_pages").select("id, handle, name, type");
  const pages = (Array.isArray(myPages) ? myPages : myPages ? [myPages] : []) as MyPage[];
  const page = pages.find((p) => p.handle === handle.toLowerCase());
  if (!page) return null;

  const { data: membersData, error: membersErr } = await supabase.rpc("list_page_members", {
    p_page_id: page.id,
  });
  if (membersErr || !Array.isArray(membersData)) return null;

  const members = membersData as PageMember[];
  const me = members.find((m) => m.user_id === userId);
  if (!me) return null;

  return {
    id: page.id,
    handle: page.handle,
    name: page.name,
    type: page.type,
    myRole: me.role,
    members,
  };
}
