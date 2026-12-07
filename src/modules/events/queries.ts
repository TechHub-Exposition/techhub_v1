import "server-only";
import { cache } from "react";
import { createPublicClient } from "@/lib/supabase/public";
import { createUserClient } from "@/lib/supabase/server";
import { mapCommentRow, type CommentRow, type RawListCommentsRow } from "@/modules/engagement";

export type EventCard = {
  slug: string;
  title: string;
  startsAt: string;
  hostName: string | null;
  hostVerified: boolean;
  autoApproved: boolean;
};

export type EventRouteStatus = "ok" | "gone" | "not_found";

export type TopicLabel = {
  slug: string;
  name: string;
};

/** A person or organisation shown on the event, with an optional https link. */
export type EventParty = { name: string; url: string | null };

export type EventDetail = {
  id: string;
  slug: string;
  type: string;
  typeName: string;
  schemaOrgType: string;
  subtype: string | null;
  subtypeName: string | null;
  topics: TopicLabel[];
  title: string;
  summary: string;
  descriptionMd: string | null;
  startsAt: string;
  endsAt: string;
  previousStartsAt: string | null;
  previousMode: "in_person" | "hybrid" | null;
  mode: "in_person" | "online" | "hybrid";
  venueName: string | null;
  address: string | null;
  city: string | null;
  onlineUrl: string | null;
  registrationMode: "url" | "none";
  registrationUrl: string | null;
  photoAlbumUrl: string | null;
  priceLkr: number | null;
  capacity: number | null;
  tags: string[];
  details: Record<string, unknown>;
  coverPath: string | null;
  status: "pending" | "approved" | "rejected";
  cancelledAt: string | null;
  approvedAt: string | null;
  /** Speakers, instructors and panelists, for `performer` JSON-LD (FR-SEO-4). */
  performers: EventParty[];
  /** Sponsor organisations, for `sponsor` JSON-LD (FR-SEO-4). */
  sponsors: EventParty[];
  hostName: string | null;
  hostHandle: string | null;
  hostIsPage: boolean;
  hostVerified: boolean;
  institutionName: string | null;
  interestedCount: number;
  goingCount: number;
  comments: CommentRow[];
  institutionSlug: string | null;
  cityName: string | null;
};

export type RawCardRow = {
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
  previous_starts_at: string | null;
  previous_mode: "in_person" | "online" | "hybrid" | null;
  mode: "in_person" | "online" | "hybrid";
  venue_name: string | null;
  address: string | null;
  city: string | null;
  online_url: string | null;
  registration_mode: "url" | "none";
  registration_url: string | null;
  photo_album_url: string | null;
  price_lkr: number | null;
  capacity: number | null;
  tags: string[];
  details: Record<string, unknown> | null;
  cover_path: string | null;
  status: "pending" | "approved" | "rejected";
  cancelled_at: string | null;
  approved_at: string | null;
  event_type: { name: string; schema_org_type: string } | null;
  host_page: { handle: string; name: string; verified: boolean } | null;
  submitter: { handle: string | null; display_name: string | null; verified: boolean } | null;
  institution: { name: string; slug: string } | null;
  city_row: { name: string } | null;
};

const DETAIL_SELECT =
  "id, slug, type, subtype, topics, title, summary, description_md, starts_at, ends_at, previous_starts_at, previous_mode, mode, venue_name, address, city, online_url, registration_mode, registration_url, photo_album_url, price_lkr, capacity, tags, details, cover_path, status, cancelled_at, approved_at, event_type:event_types(name, schema_org_type), host_page:pages(handle, name, verified), submitter:profiles!events_submitted_by_fkey(handle, display_name, verified), institution:institutions(name, slug), city_row:cities(name)";

async function resolveLookupLabels(
  supabase: ReturnType<typeof createPublicClient>,
  row: RawDetailRow,
): Promise<{ subtypeName: string | null; topicLabels: TopicLabel[] }> {
  const [subtypeRes, topicsRes] = await Promise.all([
    row.subtype
      ? supabase
          .from("event_subtypes")
          .select("name")
          .eq("type", row.type)
          .eq("slug", row.subtype)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    row.topics.length > 0
      ? supabase.from("topics").select("slug, name").in("slug", row.topics)
      : Promise.resolve({ data: [] as TopicLabel[] }),
  ]);

  if (subtypeRes && 'error' in subtypeRes && subtypeRes.error) {
    console.error("resolveLookupLabels: subtype fetch failed", subtypeRes.error);
    throw subtypeRes.error;
  }

  if (topicsRes && 'error' in topicsRes && topicsRes.error) {
    console.error("resolveLookupLabels: topics fetch failed", topicsRes.error);
    throw topicsRes.error;
  }

  const topicMap = new Map(
    ((topicsRes.data ?? []) as TopicLabel[]).map((t) => [t.slug, t.name]),
  );

  return {
    subtypeName: (subtypeRes.data as { name: string } | null)?.name ?? null,
    topicLabels: (row.topics ?? []).map((slug) => ({
      slug,
      name: topicMap.get(slug) ?? slug,
    })),
  };
}

type Sections = { performers: EventParty[]; sponsors: EventParty[] };

const PERFORMER_ROLES = ["speaker", "instructor", "panelist"];

/** People and sponsors for structured data. RLS makes them as visible as the parent event. */
async function loadSections(
  supabase: ReturnType<typeof createPublicClient>,
  eventId: string,
): Promise<Sections> {
  const [people, orgs] = await Promise.all([
    supabase
      .from("event_people")
      .select("name, link_url")
      .eq("event_id", eventId)
      .in("role", PERFORMER_ROLES)
      .order("sort"),
    supabase
      .from("event_orgs")
      .select("name, link_url")
      .eq("event_id", eventId)
      .eq("kind", "sponsor")
      .order("sort"),
  ]);
  if (people.error || orgs.error) {
    const error = people.error ?? orgs.error;
    console.error("loadSections failed:", error);
    throw new Error(error!.message);
  }
  const toParty = (r: { name: string; link_url: string | null }): EventParty => ({
    name: r.name,
    url: r.link_url,
  });
  return {
    performers: (people.data ?? []).map(toParty),
    sponsors: (orgs.data ?? []).map(toParty),
  };
}

function mapDetailRow(
  row: RawDetailRow,
  subtypeName: string | null,
  topicLabels: TopicLabel[],
  sections: Sections,
  counts: { interested: number; going: number },
  comments: CommentRow[],
): EventDetail {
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
    typeName: row.event_type?.name ?? row.type,
    schemaOrgType: row.event_type?.schema_org_type ?? "Event",
    subtype: row.subtype,
    subtypeName,
    topics: topicLabels,
    title: row.title,
    summary: row.summary,
    descriptionMd: row.description_md,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    previousStartsAt: row.previous_starts_at,
    previousMode: row.previous_mode === "in_person" || row.previous_mode === "hybrid" ? row.previous_mode : null,
    mode: row.mode,
    venueName: row.venue_name,
    address: row.address,
    city: row.city,
    onlineUrl: row.online_url,
    registrationMode: row.registration_mode,
    registrationUrl: row.registration_url,
    photoAlbumUrl: row.photo_album_url,
    priceLkr: row.price_lkr,
    capacity: row.capacity,
    tags: row.tags ?? [],
    details: row.details ?? {},
    coverPath: row.cover_path,
    status: row.status,
    cancelledAt: row.cancelled_at,
    approvedAt: row.approved_at,
    performers: sections.performers,
    sponsors: sections.sponsors,
    hostName,
    hostHandle,
    hostIsPage,
    hostVerified,
    institutionName: row.institution?.name ?? null,
    interestedCount: counts.interested,
    goingCount: counts.going,
    comments,
    institutionSlug: row.institution?.slug ?? null,
    cityName: row.city_row?.name ?? null,
  };
}

/** Shared by the feed and the landing pages so both show the same host and verified state. */
export const EVENT_CARD_SELECT =
  "slug, title, starts_at, auto_approved, host_page:pages(name, verified), submitter:profiles!events_submitted_by_fkey(display_name, verified)";

export function mapCardRow(row: RawCardRow): EventCard {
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
}

/**
 * Reads upcoming approved, non-cancelled, non-removed events via createPublicClient().
 * Throws at request time on DB/network errors so ISR keeps serving the last good page;
 * only falls back to [] during build-time prerender when Supabase is unreachable.
 */
export async function listUpcomingEvents(): Promise<EventCard[]> {
  try {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("events")
      .select(EVENT_CARD_SELECT)
      .eq("status", "approved")
      .is("cancelled_at", null)
      .is("removed_at", null)
      .gte("ends_at", new Date().toISOString())
      .order("starts_at", { ascending: true })
      .limit(20);

    if (error) {
      throw new Error(error.message);
    }

    return ((data ?? []) as unknown as RawCardRow[]).map(mapCardRow);
  } catch (err) {
    console.error("listUpcomingEvents failed:", err);
    if (process.env.NEXT_PHASE === "phase-production-build") {
      return [];
    }
    throw err;
  }
}

/**
 * FR-EVT-4 / FR-SEO-10: Determines whether /e/[slug] is 'ok', 'gone' (410), or 'not_found' (404).
 * Throws on Supabase/network errors so Next.js returns 5xx instead of a soft 404.
 */
export const getEventRouteStatus = cache(async (slug: string): Promise<EventRouteStatus> => {
  const supabase = createPublicClient();
  const { data, error } = await supabase.rpc("event_route_status", { p_slug: slug });
  if (error || (data !== "ok" && data !== "gone" && data !== "not_found")) {
    console.error("getEventRouteStatus failed:", error);
    throw new Error(error?.message ?? "Unexpected event_route_status response");
  }
  return data;
});

/**
 * Public cookie-less detail query for approved events (safe for ISR).
 */
export const getPublicEventBySlug = cache(async (slug: string): Promise<EventDetail | null> => {
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("events")
    .select(DETAIL_SELECT)
    .eq("slug", slug)
    .eq("status", "approved")
    .maybeSingle();

  if (error) {
    console.error("getPublicEventBySlug failed:", error);
    throw new Error(error.message);
  }
  if (!data) return null;

  const row = data as unknown as RawDetailRow;
  const [{ subtypeName, topicLabels }, sections, { data: countsData }] = await Promise.all([
    resolveLookupLabels(supabase, row),
    loadSections(supabase, row.id),
    // FR-RX-3: public counts only, through the aggregate RPC - never the reactions table itself.
    supabase.rpc("event_reaction_counts", { p_event_ids: [row.id] }),
  ]);
  const countsRow = (countsData as { interested: number; going: number }[] | null)?.[0];
  const counts = { interested: countsRow?.interested ?? 0, going: countsRow?.going ?? 0 };

  // FR-CMT-4: list_comments() is anon-callable and already blanks hidden/deleted bodies, so the
  // first render (and the logged-out "first 3" gate) works without any client round trip.
  const { data: commentsData } = await supabase.rpc("list_comments", { p_event_id: row.id });
  const comments = ((commentsData ?? []) as RawListCommentsRow[]).map(mapCommentRow);

  return mapDetailRow(row, subtypeName, topicLabels, sections, counts, comments);
});

/**
 * FR-EVT-4: Dynamic user-scoped query for /me/events/[slug] (submitter or admin viewing
 * pending/rejected events). RLS enforces access.
 */
/**
 * FR-SUB-8 (#30): whether the caller may edit this event (owner, host-page owner or admin). UX
 * only: RLS, the re-review trigger and cancel_event enforce the same rule in Postgres. Reuses the
 * read-only public wrapper around private.can_edit_event().
 */
export async function canEditEvent(eventId: string): Promise<boolean> {
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("can_moderate_event_comments", { p_event_id: eventId });
  if (error) {
    console.error("canEditEvent failed:", error);
    return false;
  }
  return data === true;
}

export async function getRestrictedEventBySlug(slug: string): Promise<EventDetail | null> {
  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) return null;

  const { data, error } = await supabase
    .from("events")
    .select(DETAIL_SELECT)
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    console.error("getRestrictedEventBySlug failed:", error);
    throw new Error(error.message);
  }
  if (!data) return null;

  const row = data as unknown as RawDetailRow;
  const publicClient = createPublicClient();
  const [{ subtypeName, topicLabels }, sections] = await Promise.all([
    resolveLookupLabels(publicClient, row),
    loadSections(supabase, row.id),
  ]);
  // A preview of a pending/rejected event: reactions and comments only apply once it's approved.
  return mapDetailRow(row, subtypeName, topicLabels, sections, { interested: 0, going: 0 }, []);
}
