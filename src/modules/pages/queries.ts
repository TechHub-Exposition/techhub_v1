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

export const PAGE_TYPES = ["university_club", "company", "community", "event_series"] as const;
export type PageType = (typeof PAGE_TYPES)[number];

export type DirectoryPage = {
  id: string;
  handle: string;
  name: string;
  type: PageType;
  description: string;
  city: string | null;
  cityName: string | null;
  verified: boolean;
  followers: number;
};

/** Public follower count for a single page (FR-PAGE-9). Safe for ISR. */
export async function getPageFollowerCount(pageId: string): Promise<number> {
  const supabase = createPublicClient();
  const { data, error } = await supabase.rpc("page_follower_counts", { p_page_ids: [pageId] });
  if (error || !Array.isArray(data) || !data[0]) return 0;
  return Number((data[0] as { followers: number }).followers ?? 0);
}

/**
 * Page IDs the signed-in user follows (FR-PAGE-9, FR-PAGE-11). Private to caller; dynamic only.
 * Returns null when signed out so dynamic pages can distinguish signed-out from empty follows.
 */
export async function listFollowedPageIds(): Promise<string[] | null> {
  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (authError || !userId) return null;

  const { data, error } = await supabase
    .from("page_follows")
    .select("page_id")
    .eq("user_id", userId);
  if (error || !data) return [];
  return (data as { page_id: string }[]).map((r) => r.page_id);
}

/** FR-PAGE-10: Approved pages directory with optional type and city filters. */
export async function listApprovedPages(filters: {
  type?: string;
  city?: string;
}): Promise<{ pages: DirectoryPage[]; cities: { slug: string; name: string }[] }> {
  const supabase = createPublicClient();
  let query = supabase
    .from("pages")
    .select("id, handle, name, type, description, city, verified, city_row:cities(name)")
    .eq("status", "approved")
    .order("verified", { ascending: false })
    .order("name", { ascending: true });

  if (filters.type && PAGE_TYPES.includes(filters.type as PageType)) {
    query = query.eq("type", filters.type);
  }
  if (filters.city) {
    query = query.eq("city", filters.city);
  }

  const [pagesRes, citiesRes] = await Promise.all([
    query,
    supabase.from("cities").select("slug, name").order("sort"),
  ]);

  if (pagesRes.error) {
    console.error("listApprovedPages failed:", pagesRes.error.message);
    return { pages: [], cities: (citiesRes.data ?? []) as { slug: string; name: string }[] };
  }

  type RawDirRow = {
    id: string;
    handle: string;
    name: string;
    type: PageType;
    description: string;
    city: string | null;
    verified: boolean;
    city_row: { name: string } | null;
  };
  const rows = (pagesRes.data ?? []) as unknown as RawDirRow[];
  const pageIds = rows.map((r) => r.id);

  const countMap = new Map<string, number>();
  if (pageIds.length > 0) {
    const { data: countsData } = await supabase.rpc("page_follower_counts", {
      p_page_ids: pageIds,
    });
    if (Array.isArray(countsData)) {
      for (const row of countsData as { page_id: string; followers: number }[]) {
        countMap.set(row.page_id, Number(row.followers ?? 0));
      }
    }
  }

  return {
    pages: rows.map((r) => ({
      id: r.id,
      handle: r.handle,
      name: r.name,
      type: r.type,
      description: r.description,
      city: r.city,
      cityName: r.city_row?.name ?? null,
      verified: Boolean(r.verified),
      followers: countMap.get(r.id) ?? 0,
    })),
    cities: (citiesRes.data ?? []) as { slug: string; name: string }[],
  };
}
