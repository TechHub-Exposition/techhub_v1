import "server-only";
import { cache } from "react";
import { monthRange, sltDayKey } from "./calendar-month";
import { createPublicClient } from "@/lib/supabase/public";
import { createUserClient } from "@/lib/supabase/server";
import { mapCommentRow, type CommentRow, type RawListCommentsRow } from "@/modules/engagement";
import { RECENTLY_HELD_DAYS } from "./home-rows";
import { rankSimilarEvents, type SimilarSource } from "./similar-events";
import { feedCursorSchema, sriLankaWeekEnd, sriLankaWeekend, type FeedCursor, type FeedFilters } from "./feed-params";
import type { EventLinks } from "./field-rules";
import { buildTimeline, type EventKeyDate, type TimelineDate } from "./key-dates";
import { isSafeHttpsUrl } from "@/lib/safe-url";

export type EventSummary = {
  slug: string;
  title: string;
  startsAt: string;
  hostName: string | null;
  hostVerified: boolean;
  /** FR-PAGE-6: host page is a seeded page Techhub still runs (pages.added_by_techhub). */
  addedByTechhub: boolean;
  autoApproved: boolean;
};

export type EventCard = EventSummary & {
  summary?: string;
  registrationMode?: "url" | "none";
  ongoing?: boolean;
  /** Already over when the card was loaded: shown with a "Held" badge and no reactions. */
  ended?: boolean;
  endsAt: string;
  type: string;
  typeName: string;
  subtype: string | null;
  subtypeName: string | null;
  tags?: string[];
  city: string | null;
  mode: EventDetail["mode"];
  priceLkr: number | null;
  coverPath: string | null;
  hostPageId?: string | null;
  hostHref: string | null;
  /** Social signals on feed cards (UI spec §4). Optional: not every card query loads them. */
  id?: string;
  hostLogoPath?: string | null;
  hostAvatarUrl?: string | null;
  interestedCount?: number;
  goingCount?: number;
  commentCount?: number;
  /** When the card was loaded (ms): the first render's "now" (useNow). */
  renderedAt?: number;
  registrationUrl?: string | null;
  /** The event's own website; cards show it instead of registration (FR-DISC-2). */
  websiteUrl?: string | null;
  socialLinks?: EventLinks;
  /** Key dates in order, with the entry deadline and the event itself (FR-TYPE-20). */
  timeline?: TimelineDate[];
  prizeTotalLkr?: number | null;
  teamSize?: { min: number | null; max: number | null } | null;
};

export type EventRouteStatus = "ok" | "gone" | "not_found";

export type TopicLabel = {
  slug: string;
  name: string;
};

/** A person or organisation shown on the event, with an optional https link. */
export type EventParty = { name: string; url: string | null };

/** Full person data for detail page rendering. */
export type EventPerson = {
  id: string;
  name: string;
  role: string;
  title: string | null;
  link_url: string | null;
  photo_path: string | null;
  sort: number;
};

/** Full schedule item for detail page rendering. */
export type EventScheduleItem = {
  id: string;
  starts_at: string;
  ends_at: string | null;
  title: string;
  description: string | null;
  track: string | null;
  person_ids: string[];
  sort: number;
};

/** Full organisation row for detail page rendering (FR-TYPE-4). */
export type EventOrg = {
  id: string;
  name: string;
  kind: "sponsor" | "partner" | "exhibitor";
  tier_label: string | null;
  logo_path: string | null;
  link_url: string | null;
  booth: string | null;
  slot_starts_at: string | null;
  sort: number;
};

/** Full prize row for detail page rendering (FR-TYPE-5). */
export type EventPrize = {
  id: string;
  place_label: string;
  amount_lkr: number | null;
  description: string | null;
  sort: number;
};

/** Full FAQ / rule row for detail page rendering (FR-TYPE-6). */
export type EventFaq = {
  id: string;
  kind: "faq" | "rule";
  question: string;
  answer: string | null;
  sort: number;
};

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
  /** Optional social media links, already https-checked by the DB. */
  /** The event's website and its social media. */
  socialLinks: EventLinks;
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
  addedByTechhub: boolean;
  /** Host page id, for the Follow button; null when a person hosts. */
  hostPageId: string | null;
  /** Page logo storage path (bucket/key), when a page hosts. */
  hostLogoPath: string | null;
  /** Submitter's profile photo URL, when a person hosts. */
  hostAvatarUrl: string | null;
  institutionName: string | null;
  interestedCount: number;
  goingCount: number;
  comments: CommentRow[];
  institutionSlug: string | null;
  cityName: string | null;
  /** Full people data for detail page sections (FR-TYPE-10). */
  people?: EventPerson[];
  /** Full schedule data for detail page sections (FR-TYPE-10). */
  schedule?: EventScheduleItem[];
  /** Full organisations data for detail page sections (FR-TYPE-4). */
  orgs?: EventOrg[];
  /** Full prizes data for detail page sections (FR-TYPE-5). */
  prizes?: EventPrize[];
  /** Full FAQ/rule data for detail page sections (FR-TYPE-6). */
  faqs?: EventFaq[];
  /** Stored key dates (FR-TYPE-18). */
  keyDates?: EventKeyDate[];
};

export type RawCardRow = {
  slug: string;
  title: string;
  starts_at: string;
  auto_approved: boolean;
  /** Admin posted it without a host page (events.added_by_techhub, trigger-derived). */
  added_by_techhub?: boolean;
  host_page: { name: string; verified: boolean; added_by_techhub: boolean } | null;
  submitter: { display_name: string | null; verified: boolean } | null;
};

type RawFeedCardRow = RawCardRow & {
  registration_mode: "url" | "none";
  id: string;
  summary: string;
  host_page: (NonNullable<RawCardRow["host_page"]> & { id: string; handle: string; logo_path: string | null }) | null;
  submitter: (NonNullable<RawCardRow["submitter"]> & { handle: string | null; avatar_url: string | null }) | null;
  comments: { id: string }[] | null;
  ends_at: string;
  type: string;
  subtype: string | null;
  tags: string[] | null;
  city: string | null;
  mode: EventDetail["mode"];
  price_lkr: number | null;
  cover_path: string | null;
  event_type: { name: string } | null;
  event_subtype: { name: string } | null;
  event_city: { name: string } | null;
  registration_url: string | null;
  social_links: EventLinks | null;
  details: Record<string, unknown> | null;
  event_prizes: { amount_lkr: number | null }[] | null;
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
  social_links: EventLinks | null;
  price_lkr: number | null;
  capacity: number | null;
  tags: string[];
  details: Record<string, unknown> | null;
  cover_path: string | null;
  status: "pending" | "approved" | "rejected";
  cancelled_at: string | null;
  approved_at: string | null;
  added_by_techhub?: boolean;
  event_type: { name: string; schema_org_type: string } | null;
  host_page: { id: string; handle: string; name: string; verified: boolean; logo_path: string | null; added_by_techhub: boolean } | null;
  submitter: { handle: string | null; display_name: string | null; verified: boolean; avatar_url: string | null } | null;
  institution: { name: string; slug: string } | null;
  city_row: { name: string } | null;
};

const DETAIL_SELECT =
  "id, slug, type, subtype, topics, title, summary, description_md, starts_at, ends_at, previous_starts_at, previous_mode, mode, venue_name, address, city, online_url, registration_mode, registration_url, photo_album_url, social_links, price_lkr, capacity, tags, details, cover_path, status, cancelled_at, approved_at, added_by_techhub, event_type:event_types(name, schema_org_type), host_page:pages(id, handle, name, verified, logo_path, added_by_techhub), submitter:profiles!events_submitted_by_fkey(handle, display_name, verified, avatar_url), institution:institutions(name, slug), city_row:cities(name)";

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

const PERFORMER_ROLES = ["speaker", "instructor", "panelist"];

function performersFromPeople(people: EventPerson[]): EventParty[] {
  return people
    .filter((p) => PERFORMER_ROLES.includes(p.role))
    .map((p) => ({ name: p.name, url: p.link_url }));
}

function sponsorsFromOrgs(orgs: EventOrg[]): EventParty[] {
  return orgs
    .filter((o) => o.kind === "sponsor")
    .map((o) => ({ name: o.name, url: o.link_url }));
}

/** Load full organisations data for detail page sections and JSON-LD sponsors. */
async function loadOrgs(
  supabase: ReturnType<typeof createPublicClient>,
  eventId: string,
): Promise<EventOrg[]> {
  const { data, error } = await supabase
    .from("event_orgs")
    .select("id, name, kind, tier_label, logo_path, link_url, booth, slot_starts_at, sort")
    .eq("event_id", eventId)
    .order("sort");
  if (error) {
    console.error("loadOrgs failed:", error);
    throw new Error(error.message);
  }
  return (data ?? []) as EventOrg[];
}

/** Load full prizes data for detail page sections. */
async function loadPrizes(
  supabase: ReturnType<typeof createPublicClient>,
  eventId: string,
): Promise<EventPrize[]> {
  const { data, error } = await supabase
    .from("event_prizes")
    .select("id, place_label, amount_lkr, description, sort")
    .eq("event_id", eventId)
    .order("sort");
  if (error) {
    console.error("loadPrizes failed:", error);
    throw new Error(error.message);
  }
  return (data ?? []) as EventPrize[];
}

/** Load full FAQ / rule data for detail page sections. */
async function loadFaqs(
  supabase: ReturnType<typeof createPublicClient>,
  eventId: string,
): Promise<EventFaq[]> {
  const { data, error } = await supabase
    .from("event_faq")
    .select("id, kind, question, answer, sort")
    .eq("event_id", eventId)
    .order("sort");
  if (error) {
    console.error("loadFaqs failed:", error);
    throw new Error(error.message);
  }
  return (data ?? []) as EventFaq[];
}

/**
 * A Worker can be built and served before its migration has run: PR previews, and staging, where the
 * two run side by side. Without the table there are no key dates yet, and pages must still render.
 * Any other failure throws, so a cached page keeps its last good copy.
 */
function keyDateRows<T>({ data, error }: { data: unknown; error: { code?: string; message: string } | null }): T[] {
  if (error && error.code !== "PGRST205" && error.code !== "42P01") {
    console.error("event_key_dates read failed:", error.message);
    throw new Error(error.message);
  }
  return (error ? [] : data ?? []) as T[];
}

/** Load key dates for the detail page timeline and the edit form. */
async function loadKeyDates(
  supabase: ReturnType<typeof createPublicClient>,
  eventId: string,
): Promise<EventKeyDate[]> {
  return keyDateRows<EventKeyDate>(await supabase
    .from("event_key_dates")
    .select("id, kind, title, at, has_time")
    .eq("event_id", eventId)
    .order("at"));
}

/** Key dates for a page of cards, by event id. */
async function loadCardKeyDates(ids: string[]): Promise<Map<string, EventKeyDate[]>> {
  const byEvent = new Map<string, EventKeyDate[]>();
  if (!ids.length) return byEvent;
  const rows = keyDateRows<EventKeyDate & { event_id: string }>(await createPublicClient()
    .from("event_key_dates")
    .select("event_id, id, kind, title, at, has_time")
    .in("event_id", ids));
  for (const { event_id, ...date } of rows) byEvent.set(event_id, [...(byEvent.get(event_id) ?? []), date]);
  return byEvent;
}

/** Load full people data for detail page sections. */
async function loadPeople(
  supabase: ReturnType<typeof createPublicClient>,
  eventId: string,
): Promise<EventPerson[]> {
  const { data, error } = await supabase
    .from("event_people")
    .select("id, name, role, title, link_url, photo_path, sort")
    .eq("event_id", eventId)
    .order("sort");
  if (error) {
    console.error("loadPeople failed:", error);
    throw new Error(error.message);
  }
  return (data ?? []) as EventPerson[];
}

/** Load full schedule data for detail page sections. */
async function loadSchedule(
  supabase: ReturnType<typeof createPublicClient>,
  eventId: string,
): Promise<EventScheduleItem[]> {
  const { data, error } = await supabase
    .from("event_schedule")
    .select("id, starts_at, ends_at, title, description, track, person_ids, sort")
    .eq("event_id", eventId)
    .order("sort");
  if (error) {
    console.error("loadSchedule failed:", error);
    throw new Error(error.message);
  }
  return (data ?? []) as EventScheduleItem[];
}

function mapDetailRow(
  row: RawDetailRow,
  subtypeName: string | null,
  topicLabels: TopicLabel[],
  sections: { performers: EventParty[]; sponsors: EventParty[] },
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
    socialLinks: row.social_links ?? {},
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
    addedByTechhub: addedByTechhub(row),
    hostPageId: row.host_page?.id ?? null,
    hostLogoPath: row.host_page?.logo_path ?? null,
    hostAvatarUrl: row.host_page ? null : row.submitter?.avatar_url ?? null,
    institutionName: row.institution?.name ?? null,
    interestedCount: counts.interested,
    goingCount: counts.going,
    comments,
    institutionSlug: row.institution?.slug ?? null,
    cityName: row.city_row?.name ?? null,
  };
}

/**
 * FR-PAGE-6, OI-8: "Added by Techhub" when the host page is a seeded page Techhub still runs, or
 * when an admin posted the event without a page. Both flags are DB-derived, never client-set.
 */
function addedByTechhub(row: { added_by_techhub?: boolean; host_page: { added_by_techhub: boolean } | null }): boolean {
  return row.host_page ? Boolean(row.host_page.added_by_techhub) : Boolean(row.added_by_techhub);
}

/** Shared by the feed and the landing pages so both show the same host and verified state. */
export const EVENT_CARD_SELECT =
  "slug, title, starts_at, auto_approved, added_by_techhub, host_page:pages(name, verified, added_by_techhub), submitter:profiles!events_submitted_by_fkey(display_name, verified)";

const FEED_CARD_SELECT = "id, registration_mode, slug, title, summary, starts_at, auto_approved, added_by_techhub, host_page:pages(id, handle, name, verified, logo_path, added_by_techhub), submitter:profiles!events_submitted_by_fkey(handle, display_name, verified, avatar_url), ends_at, type, subtype, tags, city, mode, price_lkr, cover_path, event_type:event_types(name), event_subtype:event_subtypes!events_subtype_fk(name), event_city:cities(name), comments(id), registration_url, social_links, details, event_prizes(amount_lkr)";
/** Cards show "99+" past this; keeps the embedded comment ids small. */
const CARD_COMMENT_CAP = 100;


/** FR-RX-3: public counts for a page of cards through the aggregate RPC, never the reactions table. */
async function loadReactionCounts(ids: string[]): Promise<Map<string, { interested: number; going: number }>> {
  const counts = new Map<string, { interested: number; going: number }>();
  if (!ids.length) return counts;
  const { data, error } = await createPublicClient().rpc("event_reaction_counts", { p_event_ids: ids });
  if (error) {
    console.error("event_reaction_counts failed:", error.message);
    return counts;
  }
  for (const row of (data ?? []) as { event_id: string; interested: number; going: number }[]) {
    counts.set(row.event_id, { interested: Number(row.interested), going: Number(row.going) });
  }
  return counts;
}

const wholeNumber = (value: unknown) => (typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null);

/** Cards for the loaded rows, with their reaction counts and key dates. */
async function toFeedCards(rows: RawFeedCardRow[]): Promise<EventCard[]> {
  const ids = rows.map((row) => row.id);
  const [counts, keyDates] = await Promise.all([loadReactionCounts(ids), loadCardKeyDates(ids)]);
  return rows.map((row) => mapFeedCardRow(row, counts, keyDates.get(row.id) ?? []));
}

function mapFeedCardRow(row: RawFeedCardRow, counts: Map<string, { interested: number; going: number }>, keyDates: EventKeyDate[]): EventCard {
  const c = counts.get(row.id);
  const now = Date.now();
  const prizeTotal = (row.event_prizes ?? []).reduce((sum, prize) => sum + (prize.amount_lkr ?? 0), 0);
  const team = { min: wholeNumber(row.details?.team_size_min), max: wholeNumber(row.details?.team_size_max) };
  return {
    ...mapCardRow(row),
    renderedAt: now,
    registrationUrl: isSafeHttpsUrl(row.registration_url) ? row.registration_url : null,
    websiteUrl: isSafeHttpsUrl(row.social_links?.website) ? row.social_links.website : null,
    socialLinks: row.social_links ?? {},
    timeline: buildTimeline({ startsAt: row.starts_at, endsAt: row.ends_at, details: row.details, keyDates }),
    prizeTotalLkr: prizeTotal || null,
    teamSize: team.min || team.max ? team : null,
    registrationMode: row.registration_mode,
    id: row.id,
    summary: row.summary,
    ongoing: Date.parse(row.starts_at) < now && now < Date.parse(row.ends_at),
    ended: Date.parse(row.ends_at) <= now,
    endsAt: row.ends_at,
    type: row.type,
    typeName: row.event_type?.name ?? row.type,
    subtype: row.subtype,
    subtypeName: row.event_subtype?.name ?? row.subtype,
    tags: row.tags ?? [],
    city: row.event_city?.name ?? row.city,
    mode: row.mode,
    priceLkr: row.price_lkr,
    coverPath: row.cover_path,
    hostPageId: row.host_page?.id ?? null,
    hostHref: row.host_page?.handle ? `/p/${row.host_page.handle}` : row.submitter?.handle ? `/u/${row.submitter.handle}` : null,
    hostLogoPath: row.host_page ? row.host_page.logo_path : null,
    hostAvatarUrl: row.host_page ? null : row.submitter?.avatar_url ?? null,
    interestedCount: c?.interested ?? 0,
    goingCount: c?.going ?? 0,
    commentCount: row.comments?.length ?? 0,
  };
}

export async function getSearchFeedCards(slugs: string[]): Promise<EventCard[]> {
  if (!slugs.length) return [];
  const { data, error } = await createPublicClient().from("events").select(FEED_CARD_SELECT).in("slug", slugs).eq("status", "approved").is("removed_at", null)
    // Visible comments only, capped per event (embedded-resource filters apply per parent row).
    .eq("comments.hidden", false).limit(CARD_COMMENT_CAP, { referencedTable: "comments" });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as RawFeedCardRow[];
  const bySlug = new Map((await toFeedCards(rows)).map((card) => [card.slug, card]));
  return slugs.flatMap((slug) => bySlug.get(slug) ?? []);
}

export function mapCardRow(row: RawCardRow): EventSummary {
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
    addedByTechhub: addedByTechhub(row),
    autoApproved: Boolean(row.auto_approved),
  };
}

const FEED_PAGE_SIZE = 20;

/** Why a personal filter (Following, For you) has nothing to filter by. */
type FeedEmptyReason = "signed_out" | "no_follows" | "no_interests";
function emptyFeed(emptyReason?: FeedEmptyReason) {
  return { events: [] as EventCard[], nextCursor: undefined, emptyReason };
}

export async function listUpcomingEvents(): Promise<EventCard[]> {
  return (await getUpcomingFeed()).events;
}

/** What the "Upcoming similar events" block shows per event. */
export type SimilarEvent = Pick<EventCard, "slug" | "title" | "startsAt" | "type" | "typeName" | "subtypeName" | "coverPath">;

/** Upcoming events are few; this only bounds the row count if they stop being few. */
const SIMILAR_SCAN = 100;

/**
 * FR-SEO-10: upcoming events like this one (rankSimilarEvents has the order). The block is
 * optional, so a failed read hides it instead of failing the event page.
 */
export async function getSimilarEvents(event: SimilarSource): Promise<SimilarEvent[]> {
  const matches = [
    `type.eq.${event.type}`,
    event.city && `city.eq.${event.city}`,
    event.hostPageId && `host_page_id.eq.${event.hostPageId}`,
  ].filter(Boolean).join(",");
  const { data, error } = await createPublicClient()
    .from("events")
    .select("slug, title, starts_at, type, subtype, city, host_page_id, cover_path, event_type:event_types(name), event_subtype:event_subtypes!events_subtype_fk(name)")
    .eq("status", "approved")
    .is("cancelled_at", null)
    .is("removed_at", null)
    .gt("ends_at", new Date().toISOString())
    .neq("slug", event.slug)
    .or(matches)
    .order("starts_at")
    .limit(SIMILAR_SCAN);
  if (error) {
    console.error("getSimilarEvents failed:", error.code);
    return [];
  }
  const rows = (data ?? []) as unknown as (Pick<RawFeedCardRow, "slug" | "title" | "starts_at" | "type" | "subtype" | "city" | "cover_path" | "event_type" | "event_subtype"> & { host_page_id: string | null })[];
  return rankSimilarEvents(event, rows.map((row) => ({
    slug: row.slug,
    title: row.title,
    startsAt: row.starts_at,
    type: row.type,
    typeName: row.event_type?.name ?? row.type,
    subtype: row.subtype,
    subtypeName: row.event_subtype?.name ?? row.subtype,
    city: row.city,
    hostPageId: row.host_page_id,
    coverPath: row.cover_path,
  })));
}

/**
 * Reads only public, active events, most engaging first (FR-DISC-12), then soonest. A score that
 * changes between two pages can move an event across the cursor: FeedContinuation drops repeats.
 * On refresh failure, ISR keeps serving the last good page.
 */
export async function getUpcomingFeed(filters: FeedFilters = {}, cursor?: FeedCursor) {
  try {
    const now = new Date();
    const nowIso = now.toISOString();
    const weekend = filters.date === "this-weekend" ? sriLankaWeekend(now) : null;
    let followedIds: string[] | null = null;
    let interests: string[] | null = null;
    if (filters.following === "1" || filters.foryou === "1") {
      // AGENTS.md rule 7: createUserClient() reads cookies, so the following and foryou filters must
      // ONLY be passed from dynamic routes (/feed, /api/feed) and never from the ISR home page (/).
      const userClient = await createUserClient();
      const { data: claims, error: authError } = await userClient.auth.getClaims();
      const userId = claims?.claims?.sub;
      if (authError || !userId) return emptyFeed("signed_out");
      if (filters.following === "1") {
        const { data: follows, error: followsErr } = await userClient
          .from("page_follows")
          .select("page_id")
          .eq("user_id", userId);
        if (followsErr) throw new Error(followsErr.message);
        followedIds = (follows ?? []).map((r: { page_id: string }) => r.page_id);
        if (followedIds.length === 0) return emptyFeed("no_follows");
      }
      if (filters.foryou === "1") {
        // FR-PRO-7. Owner-only by RLS: a caller can only ever read their own interests.
        const { data: profile, error: profileErr } = await userClient
          .from("profile_private")
          .select("interests")
          .eq("user_id", userId)
          .maybeSingle();
        if (profileErr) throw new Error(profileErr.message);
        const picked = (profile?.interests ?? []) as string[];
        if (picked.length === 0) return emptyFeed("no_interests");
        interests = picked;
      }
    }

    let query = createPublicClient()
      .from("events")
      .select(`${FEED_CARD_SELECT}, engagement_score`)
      .eq("comments.hidden", false)
      .limit(CARD_COMMENT_CAP, { referencedTable: "comments" })
      .eq("status", "approved")
      .is("cancelled_at", null)
      .is("removed_at", null)
      .gt("ends_at", weekend && weekend.start > nowIso ? weekend.start : nowIso);

    if (followedIds) query = query.in("host_page_id", followedIds);
    if (interests) query = query.overlaps("topics", interests);

    if (filters.date === "this-week") query = query.gte("starts_at", nowIso).lt("starts_at", sriLankaWeekEnd(now));
    if (weekend) query = query.lt("starts_at", weekend.end);
    if (filters.price === "free") query = query.eq("price_lkr", 0);
    if (filters.city) query = query.eq("city", filters.city);
    if (filters.mode === "online") query = query.in("mode", ["online", "hybrid"]);
    if (filters.type) query = query.eq("type", filters.type);
    if (filters.subtype) query = query.eq("subtype", filters.subtype);
    if (cursor) {
      const { score, startsAt, slug } = feedCursorSchema.parse(cursor);
      query = query.or([
        `engagement_score.lt.${score}`,
        `and(engagement_score.eq.${score},starts_at.gt.${startsAt})`,
        `and(engagement_score.eq.${score},starts_at.eq.${startsAt},slug.gt.${slug})`,
      ].join(","));
    }

    const { data, error } = await query
      .order("engagement_score", { ascending: false })
      .order("starts_at", { ascending: true })
      .order("slug", { ascending: true })
      .limit(FEED_PAGE_SIZE + 1);

    if (error) {
      throw new Error(error.message);
    }

    const rows = (data ?? []) as unknown as (RawFeedCardRow & { engagement_score: number })[];
    const pageRows = rows.slice(0, FEED_PAGE_SIZE);
    const events = await toFeedCards(pageRows);
    const last = pageRows.at(-1);
    return {
      events,
      nextCursor: rows.length > FEED_PAGE_SIZE && last
        ? { score: last.engagement_score, startsAt: last.starts_at, slug: last.slug }
        : undefined,
      emptyReason: undefined,
    };
  } catch (err) {
    console.error("listUpcomingEvents failed:", err);
    if (process.env.NEXT_PHASE === "phase-production-build") {
      return emptyFeed();
    }
    throw err;
  }
}

const HOME_ROWS_LIMIT = 120;

/**
 * Home rows (ISR, cookie-free): up to HOME_ROWS_LIMIT upcoming events with card signals, most
 * engaging first (FR-DISC-12), for the home feed, the "this week" row and one row per event type.
 */
export async function getHomeRowEvents(): Promise<EventCard[]> {
  try {
    const { data, error } = await createPublicClient()
      .from("events")
      .select(FEED_CARD_SELECT)
      .eq("comments.hidden", false)
      .limit(CARD_COMMENT_CAP, { referencedTable: "comments" })
      .eq("status", "approved")
      .is("cancelled_at", null)
      .is("removed_at", null)
      .gt("ends_at", new Date().toISOString())
      .order("engagement_score", { ascending: false })
      .order("starts_at", { ascending: true })
      .order("slug", { ascending: true })
      .limit(HOME_ROWS_LIMIT);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as unknown as RawFeedCardRow[];
    return await toFeedCards(rows);
  } catch (err) {
    console.error("getHomeRowEvents failed:", err);
    if (process.env.NEXT_PHASE === "phase-production-build") return [];
    throw err;
  }
}

/**
 * FR-DISC-8a: events that ended in the last year, most recent first, for the "Recently held"
 * sections on Explore and (while few events are upcoming) the home page (ISR, public client).
 */
export async function getRecentlyHeldCards(limit: number): Promise<EventCard[]> {
  try {
    const now = Date.now();
    const { data, error } = await createPublicClient()
      .from("events")
      .select(FEED_CARD_SELECT)
      .eq("comments.hidden", false)
      .limit(CARD_COMMENT_CAP, { referencedTable: "comments" })
      .eq("status", "approved")
      .is("cancelled_at", null)
      .is("removed_at", null)
      .lte("ends_at", new Date(now).toISOString())
      .gte("ends_at", new Date(now - RECENTLY_HELD_DAYS * 86_400_000).toISOString())
      .order("ends_at", { ascending: false })
      .order("slug", { ascending: true })
      .limit(limit);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as unknown as RawFeedCardRow[];
    return await toFeedCards(rows);
  } catch (err) {
    console.error("getRecentlyHeldCards failed:", err);
    // The section is optional: never fail the page over it.
    return [];
  }
}

/** FR-PAGE-1: a page's upcoming events as social cards, for /p/[handle] (ISR, public client). */
export async function getPageUpcomingCards(pageId: string, limit = 12): Promise<EventCard[]> {
  const { data, error } = await createPublicClient()
    .from("events")
    .select(FEED_CARD_SELECT)
    .eq("comments.hidden", false)
    .limit(CARD_COMMENT_CAP, { referencedTable: "comments" })
    .eq("host_page_id", pageId)
    .eq("status", "approved")
    .is("cancelled_at", null)
    .is("removed_at", null)
    .gt("ends_at", new Date().toISOString())
    .order("starts_at", { ascending: true })
    .order("slug", { ascending: true })
    .limit(limit);
  if (error) throw new Error(`getPageUpcomingCards failed: ${error.code}`);
  const rows = (data ?? []) as unknown as RawFeedCardRow[];
  return await toFeedCards(rows);
}

export async function listWeekendEvents() {
  const now = new Date();
  const nowIso = now.toISOString();
  const weekend = sriLankaWeekend(now);
  const { data, error } = await createPublicClient()
    .from("events")
    .select("slug, title, starts_at")
    .eq("status", "approved")
    .is("removed_at", null)
    .is("cancelled_at", null)
    .gt("ends_at", weekend.start > nowIso ? weekend.start : nowIso)
    .lt("starts_at", weekend.end)
    .order("starts_at")
    .order("slug")
    .limit(3);
  if (error) {
    console.error("listWeekendEvents failed:", error.code);
    return null;
  }
  return data;
}

export async function listFeedSubtypes(type: string): Promise<TopicLabel[]> {
  const { data, error } = await createPublicClient()
    .from("event_subtypes")
    .select("slug, name")
    .eq("type", type)
    .order("sort")
    .order("name");
  if (error) throw new Error(error.message);
  return data as TopicLabel[];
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
  const [{ subtypeName, topicLabels }, orgs, { data: countsData }, people, schedule, prizes, faqs, keyDates] = await Promise.all([
    resolveLookupLabels(supabase, row),
    loadOrgs(supabase, row.id),
    // FR-RX-3: public counts only, through the aggregate RPC - never the reactions table itself.
    supabase.rpc("event_reaction_counts", { p_event_ids: [row.id] }),
    loadPeople(supabase, row.id),
    loadSchedule(supabase, row.id),
    loadPrizes(supabase, row.id),
    loadFaqs(supabase, row.id),
    loadKeyDates(supabase, row.id),
  ]);
  const sections = { performers: performersFromPeople(people), sponsors: sponsorsFromOrgs(orgs) };
  const countsRow = (countsData as { interested: number; going: number }[] | null)?.[0];
  const counts = { interested: countsRow?.interested ?? 0, going: countsRow?.going ?? 0 };

  // FR-CMT-4: list_comments() is anon-callable and already blanks hidden/deleted bodies, so the
  // first render (and the logged-out "first 3" gate) works without any client round trip.
  const { data: commentsData } = await supabase.rpc("list_comments", { p_event_id: row.id });
  const comments = ((commentsData ?? []) as RawListCommentsRow[]).map(mapCommentRow);

  return { ...mapDetailRow(row, subtypeName, topicLabels, sections, counts, comments), people, schedule, orgs, prizes, faqs, keyDates };
});

/** The calendar download only needs times, title and location. It never loads event discussion. */
export async function getPublicCalendarEvent(slug: string) {
  const { data, error } = await createPublicClient()
    .from("events")
    .select("slug, title, starts_at, ends_at, mode, venue_name, address, city, city_row:cities(name)")
    .eq("slug", slug)
    .eq("status", "approved")
    .is("removed_at", null)
    .is("cancelled_at", null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const row = data as unknown as {
    slug: string;
    title: string;
    starts_at: string;
    ends_at: string;
    mode: EventDetail["mode"];
    venue_name: string | null;
    address: string | null;
    city: string | null;
    city_row: { name: string } | null;
  };
  return {
    slug: row.slug,
    title: row.title,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    mode: row.mode,
    venueName: row.venue_name,
    address: row.address,
    city: row.city_row?.name ?? row.city,
  };
}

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
  const [{ subtypeName, topicLabels }, orgs, people, schedule, prizes, faqs, keyDates] = await Promise.all([
    resolveLookupLabels(publicClient, row),
    loadOrgs(supabase, row.id),
    loadPeople(supabase, row.id),
    loadSchedule(supabase, row.id),
    loadPrizes(supabase, row.id),
    loadFaqs(supabase, row.id),
    loadKeyDates(supabase, row.id),
  ]);
  const sections = { performers: performersFromPeople(people), sponsors: sponsorsFromOrgs(orgs) };
  // A preview of a pending/rejected event: reactions and comments only apply once it's approved.
  return { ...mapDetailRow(row, subtypeName, topicLabels, sections, { interested: 0, going: 0 }, []), people, schedule, orgs, prizes, faqs, keyDates };
}

/** One event on /calendar: enough for a grid chip and the day panel. */
export type CalendarEvent = {
  slug: string;
  title: string;
  startsAt: string;
  typeName: string;
  hostName: string | null;
  place: string | null;
};

const CALENDAR_PAGE_SIZE = 100;

/** Approved, not cancelled events starting in [start, end): past ones too (ISR, public client). */
export async function getCalendarEvents(range: { start: string; end: string }): Promise<CalendarEvent[]> {
  try {
    type Row = {
      slug: string;
      title: string;
      starts_at: string;
      mode: EventDetail["mode"];
      city: string | null;
      host_page: { name: string } | null;
      submitter: { display_name: string | null } | null;
      event_type: { name: string } | null;
      event_city: { name: string } | null;
    };
    const db = createPublicClient();
    const rows: Row[] = [];
    for (let offset = 0; ; offset += CALENDAR_PAGE_SIZE) {
      const { data, error } = await db
        .from("events")
        .select("slug, title, starts_at, mode, city, host_page:pages(name), submitter:profiles!events_submitted_by_fkey(display_name), event_type:event_types(name), event_city:cities(name)")
        .eq("status", "approved")
        .is("cancelled_at", null)
        .is("removed_at", null)
        .gte("starts_at", range.start)
        .lt("starts_at", range.end)
        .order("starts_at", { ascending: true })
        .order("slug", { ascending: true })
        .range(offset, offset + CALENDAR_PAGE_SIZE - 1);
      if (error) throw new Error(error.message);
      rows.push(...(data as unknown as Row[]));
      if (data.length < CALENDAR_PAGE_SIZE) break;
    }
    return rows.map((row) => ({
      slug: row.slug,
      title: row.title,
      startsAt: row.starts_at,
      typeName: row.event_type?.name ?? "",
      hostName: row.host_page?.name ?? row.submitter?.display_name ?? null,
      place: row.mode === "online" ? null : row.event_city?.name ?? row.city,
    }));
  } catch (err) {
    console.error("getCalendarEvents failed:", err);
    if (process.env.NEXT_PHASE === "phase-production-build") return [];
    throw err;
  }
}

/** The next event to start, for a calendar that opens on an empty day. Optional: null on failure. */
export async function getNextCalendarEvent(now: Date) {
  const { data, error } = await createPublicClient().from("events").select("slug, title, starts_at")
    .eq("status", "approved").is("cancelled_at", null).is("removed_at", null)
    .gt("starts_at", now.toISOString())
    .order("starts_at").order("slug").limit(1).maybeSingle();
  if (error) console.error("getNextCalendarEvent failed", error.code);
  return data;
}

/** Only fetch timestamps for the year overview. The public API caps each page at 100 rows. */
export async function getCalendarCounts(year: number): Promise<Record<string, number> | null> {
  const start = monthRange({ year, month: 1 }).start;
  const end = monthRange({ year: year + 1, month: 1 }).start;
  const db = createPublicClient();
  const counts: Record<string, number> = {};
  for (let offset = 0; ; offset += CALENDAR_PAGE_SIZE) {
    const { data, error } = await db.from("events").select("starts_at")
      .eq("status", "approved").is("cancelled_at", null).is("removed_at", null)
      .gte("starts_at", start).lt("starts_at", end)
      .order("starts_at").order("id").range(offset, offset + CALENDAR_PAGE_SIZE - 1);
    if (error) {
      console.error("getCalendarCounts failed", error.code);
      return null;
    }
    for (const event of data) {
      const day = sltDayKey(event.starts_at);
      counts[day] = (counts[day] ?? 0) + 1;
    }
    if (data.length < CALENDAR_PAGE_SIZE) return counts;
  }
}
