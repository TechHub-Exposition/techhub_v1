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
