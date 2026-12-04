import "server-only";
import { createPublicClient } from "@/lib/supabase/public";
import { createUserClient } from "@/lib/supabase/server";

export type EventCard = {
  slug: string;
  title: string;
  startsAt: string;
  hostName: string | null;
  hostVerified: boolean;
  autoApproved: boolean;
};

export type EventRouteStatus = "ok" | "gone" | "not_found";

export type EventDetail = {
  id: string;
  slug: string;
  type: string;
  subtype: string | null;
  topics: string[];
  title: string;
  summary: string;
  descriptionMd: string | null;
  startsAt: string;
  endsAt: string;
  mode: "in_person" | "online" | "hybrid";
  venueName: string | null;
  address: string | null;
  city: string | null;
  onlineUrl: string | null;
  registrationMode: "url" | "none";
  registrationUrl: string | null;
  priceLkr: number | null;
  capacity: number | null;
  tags: string[];
  details: Record<string, unknown>;
  coverPath: string | null;
  status: "pending" | "approved" | "rejected";
  cancelledAt: string | null;
  hostName: string | null;
  hostHandle: string | null;
  hostIsPage: boolean;
  hostVerified: boolean;
  institutionName: string | null;
};

type RawCardRow = {
  slug: string;
  title: string;
  starts_at: string;
  auto_approved: boolean;
  host_page: { name: string; verified: boolean } | null;
  submitter: { display_name: string | null; verified: boolean } | null;
};

type RawDetailRow = {
  id: string;
  slug: string;
  type: string;
  subtype: string | null;
  topics: string[];
  title: string;
  summary: string;
  description_md: string | null;
  starts_at: string;
  ends_at: string;
  mode: "in_person" | "online" | "hybrid";
  venue_name: string | null;
  address: string | null;
  city: string | null;
  online_url: string | null;
  registration_mode: "url" | "none";
  registration_url: string | null;
  price_lkr: number | null;
  capacity: number | null;
  tags: string[];
  details: Record<string, unknown> | null;
  cover_path: string | null;
  status: "pending" | "approved" | "rejected";
  cancelled_at: string | null;
  host_page: { handle: string; name: string; verified: boolean } | null;
  submitter: { handle: string | null; display_name: string | null; verified: boolean } | null;
  institution: { name: string } | null;
};

const DETAIL_SELECT =
  "id, slug, type, subtype, topics, title, summary, description_md, starts_at, ends_at, mode, venue_name, address, city, online_url, registration_mode, registration_url, price_lkr, capacity, tags, details, cover_path, status, cancelled_at, host_page:pages(handle, name, verified), submitter:profiles!events_submitted_by_fkey(handle, display_name, verified), institution:institutions(name)";

function mapDetailRow(row: RawDetailRow): EventDetail {
  const hostIsPage = Boolean(row.host_page);
  const hostName = row.host_page?.name ?? row.submitter?.display_name ?? null;
  const hostHandle = row.host_page?.handle ?? row.submitter?.handle ?? null;
  const hostVerified = row.host_page
    ? Boolean(row.host_page.verified)
    : Boolean(row.submitter?.verified);

  return {
    id: row.id,
    slug: row.slug,
    type: row.type,
    subtype: row.subtype,
    topics: row.topics ?? [],
    title: row.title,
    summary: row.summary,
    descriptionMd: row.description_md,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    mode: row.mode,
    venueName: row.venue_name,
    address: row.address,
    city: row.city,
    onlineUrl: row.online_url,
    registrationMode: row.registration_mode,
    registrationUrl: row.registration_url,
    priceLkr: row.price_lkr,
    capacity: row.capacity,
    tags: row.tags ?? [],
    details: row.details ?? {},
    coverPath: row.cover_path,
    status: row.status,
    cancelledAt: row.cancelled_at,
    hostName,
    hostHandle,
    hostIsPage,
    hostVerified,
    institutionName: row.institution?.name ?? null,
  };
}

/**
 * Reads upcoming approved, non-cancelled events via createPublicClient() (FR-EVT-6).
 */
export async function listUpcomingEvents(): Promise<EventCard[]> {
  try {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("events")
      .select(
        "slug, title, starts_at, auto_approved, host_page:pages(name, verified), submitter:profiles!events_submitted_by_fkey(display_name, verified)",
      )
      .eq("status", "approved")
      .is("cancelled_at", null)
      .gte("ends_at", new Date().toISOString())
      .order("starts_at", { ascending: true })
      .limit(20);

    if (error || !data) return [];

    return (data as unknown as RawCardRow[]).map((row) => {
      const hostName = row.host_page?.name ?? row.submitter?.display_name ?? null;
      const hostVerified = row.host_page
        ? Boolean(row.host_page.verified)
        : Boolean(row.submitter?.verified);

      return {
        slug: row.slug,
        title: row.title,
        startsAt: row.starts_at,
        hostName,
        hostVerified,
        autoApproved: Boolean(row.auto_approved),
      };
    });
  } catch {
    return [];
  }
}

/**
 * FR-EVT-4 / FR-SEO-10: Determines whether /e/[slug] is 'ok', 'gone' (410), or 'not_found' (404).
 */
export async function getEventRouteStatus(slug: string): Promise<EventRouteStatus> {
  try {
    const supabase = createPublicClient();
    const { data, error } = await supabase.rpc("event_route_status", { p_slug: slug });
    if (error || (data !== "ok" && data !== "gone" && data !== "not_found")) {
      return "not_found";
    }
    return data;
  } catch {
    return "not_found";
  }
}

/**
 * Public cookie-less detail query for approved events (safe for ISR).
 */
export async function getPublicEventBySlug(slug: string): Promise<EventDetail | null> {
  try {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("events")
      .select(DETAIL_SELECT)
      .eq("slug", slug)
      .eq("status", "approved")
      .maybeSingle();

    if (error || !data) return null;
    return mapDetailRow(data as unknown as RawDetailRow);
  } catch {
    return null;
  }
}

/**
 * FR-EVT-4: Dynamic user-scoped fallback for pending/rejected slugs.
 * RLS ensures only the submitter or an admin receives a row; everyone else gets null (404).
 */
export async function getRestrictedEventBySlug(slug: string): Promise<EventDetail | null> {
  try {
    const supabase = await createUserClient();
    const { data: claims, error: authError } = await supabase.auth.getClaims();
    if (authError || !claims?.claims?.sub) return null;

    const { data, error } = await supabase
      .from("events")
      .select(DETAIL_SELECT)
      .eq("slug", slug)
      .maybeSingle();

    if (error || !data) return null;
    return mapDetailRow(data as unknown as RawDetailRow);
  } catch {
    return null;
  }
}
