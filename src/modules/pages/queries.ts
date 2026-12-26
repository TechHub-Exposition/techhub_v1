import "server-only";
import { createPublicClient } from "@/lib/supabase/public";
import { createUserClient } from "@/lib/supabase/server";
import { PAGE_TYPES, type PageType } from "./schemas";
import { rankPages } from "./top-pages";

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

export type PageDetail = {
  id: string;
  handle: string;
  name: string;
  type: "university_club" | "company" | "community" | "event_series";
  description: string;
  logo_path: string | null;
  banner_path: string | null;
  links: Record<string, string>;
  contact_email: string | null;
  city: string | null;
  status: "pending" | "approved" | "rejected";
  verified: boolean;
  /** FR-PAGE-6: a seeded page Techhub runs until it is handed to the organiser. */
  added_by_techhub: boolean;
  institution: { name: string; slug: string } | null;
  city_row: { name: string } | null;
};

const PAGE_DETAIL_SELECT =
  "id, handle, name, type, description, logo_path, banner_path, links, contact_email, city, status, verified, added_by_techhub, institution:institutions(name, slug), city_row:cities(name)";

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
 * scopes this - pages_read allows status <> 'approved' only for page members/is_admin()). Dynamic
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

/** FR-ORG-3: approved pages the caller is a member of: the only pages they can post events under. */
export async function listMyApprovedPages(): Promise<MyPage[]> {
  const supabase = await createUserClient();
  const { data, error } = await supabase
    .rpc("my_pages")
    .select("id, handle, name, type")
    .eq("status", "approved");
  if (error || !data) return [];
  return (Array.isArray(data) ? data : [data]) as MyPage[];
}

/**
 * FR-PAGE-4 (#140): ids of the pages the signed-in user owns (not just admins), so /me/pages can
 * offer a transfer. RLS on page_members returns only rows of pages the caller is a member of; the
 * start_transfer RPC re-checks ownership. Dynamic routes only: reads the session.
 */
export async function listMyOwnedPageIds(userId: string): Promise<Set<string>> {
  const supabase = await createUserClient();
  const { data, error } = await supabase
    .from("page_members")
    .select("page_id")
    .eq("user_id", userId)
    .eq("role", "owner");
  if (error || !data) return new Set();
  return new Set((data as { page_id: string }[]).map((r) => r.page_id));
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

/** FR-PAGE-7: Load a page and its members for /me/pages/[handle]/members if caller is a member. */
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

export type MyPageWithStatus = MyPage & { status: "pending" | "approved" | "rejected" };

/** FR-PAGE-2 (#31): the owner's own pages list on /me/pages, status included. */
export async function listMyPagesWithStatus(): Promise<MyPageWithStatus[]> {
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("my_pages").select("id, handle, name, type, status");
  if (error || !data) return [];
  return (Array.isArray(data) ? data : [data]) as MyPageWithStatus[];
}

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
  /** Storage path (bucket/key) of the page logo. */
  logoPath: string | null;
  bannerPath: string | null;
  /** Approved, active events that haven't ended. */
  upcoming: number;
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

/** FR-PAGE-10: approved pages, most followed first, with optional type and city filters. */
export async function listApprovedPages(filters: {
  type?: string;
  city?: string;
}): Promise<{ pages: DirectoryPage[]; cities: { slug: string; name: string }[] }> {
  const supabase = createPublicClient();
  let query = supabase
    .from("pages")
    .select("id, handle, name, type, description, city, verified, logo_path, banner_path, city_row:cities(name)")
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
    logo_path: string | null;
    banner_path: string | null;
    city_row: { name: string } | null;
  };
  const rows = (pagesRes.data ?? []) as unknown as RawDirRow[];
  const pageIds = rows.map((r) => r.id);

  const countMap = new Map<string, number>();
  const upcomingMap = new Map<string, number>();
  if (pageIds.length > 0) {
    const [{ data: countsData }, { data: upcomingData }] = await Promise.all([
      supabase.rpc("page_follower_counts", { p_page_ids: pageIds }),
      supabase
        .from("events")
        .select("host_page_id")
        .in("host_page_id", pageIds)
        .eq("status", "approved")
        .is("cancelled_at", null)
        .is("removed_at", null)
        .gt("ends_at", new Date().toISOString())
        .limit(1000),
    ]);
    for (const row of (upcomingData ?? []) as { host_page_id: string }[]) {
      upcomingMap.set(row.host_page_id, (upcomingMap.get(row.host_page_id) ?? 0) + 1);
    }
    if (Array.isArray(countsData)) {
      for (const row of countsData as { page_id: string; followers: number }[]) {
        countMap.set(row.page_id, Number(row.followers ?? 0));
      }
    }
  }

  return {
    pages: rankPages(rows.map((r) => ({
      id: r.id,
      handle: r.handle,
      name: r.name,
      type: r.type,
      description: r.description,
      city: r.city,
      cityName: r.city_row?.name ?? null,
      verified: Boolean(r.verified),
      followers: countMap.get(r.id) ?? 0,
      logoPath: r.logo_path,
      bannerPath: r.banner_path,
      upcoming: upcomingMap.get(r.id) ?? 0,
    }))),
    cities: (citiesRes.data ?? []) as { slug: string; name: string }[],
  };
}

export type PageProposal = {
  /** FR-PAGE-3: identity fields the owner changed on an approved page, waiting for admin review. */
  proposed: Record<string, unknown> | null;
  proposedAt: string | null;
  /** Why an admin turned down the owner's last proposal, until they propose again. */
  rejectionReason: string | null;
};

/** The owner's pending edit of an approved page (RLS page_review_read: owners and admins). Dynamic only. */
export async function getPageProposal(pageId: string): Promise<PageProposal> {
  const supabase = await createUserClient();
  const { data } = await supabase
    .from("page_review")
    .select("proposed, proposed_at, proposal_rejection_reason")
    .eq("page_id", pageId)
    .maybeSingle();
  const row = data as { proposed: Record<string, unknown> | null; proposed_at: string | null; proposal_rejection_reason: string | null } | null;
  return {
    proposed: row?.proposed ?? null,
    proposedAt: row?.proposed_at ?? null,
    rejectionReason: row?.proposal_rejection_reason ?? null,
  };
}
