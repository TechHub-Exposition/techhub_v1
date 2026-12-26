import "server-only";
import { createPublicClient } from "@/lib/supabase/public";
import { listInstitutions } from "@/modules/institutions";
import { RECENTLY_HELD_DAYS } from "./home-rows";
import { searchDateRange, searchLandingHref, showHeldMatches, type EventSearch } from "./search-params";

type Option = { slug: string; name: string };
type InstitutionOption = Option & { id: string };
export type EventSearchOptions = {
  types: Option[];
  subtypes: (Option & { type: string })[];
  topics: Option[];
  cities: Option[];
  institutions: InstitutionOption[];
};

export async function loadEventSearchOptions(): Promise<EventSearchOptions | null> {
  const db = createPublicClient();
  try {
    const [types, subtypes, topics, cities, institutions] = await Promise.all([
      db.from("event_types").select("slug, name").order("sort").order("name"),
      db.from("event_subtypes").select("slug, name, type").order("sort").order("name"),
      db.from("topics").select("slug, name").order("name"),
      db.from("cities").select("slug, name").order("name"),
      listInstitutions(),
    ]);
    const queryError = types.error ?? subtypes.error ?? topics.error ?? cities.error;
    if (queryError) throw queryError;
    return {
      types: types.data ?? [],
      subtypes: subtypes.data ?? [],
      topics: topics.data ?? [],
      cities: cities.data ?? [],
      institutions: institutions.map(({ id, slug, name }) => ({ id, slug, name })),
    };
  } catch {
    console.error("loadEventSearchOptions failed");
    return null;
  }
}

const PAGE_SIZE = 20;
type ResultRow = { id: string; slug: string; title: string; starts_at: string; ends_at: string };

const HELD_LIMIT = 6;
const DAY_MS = 86_400_000;
/**
 * search_events returns the oldest starts first and at most HELD_SCAN rows, so the last weeks are
 * searched before the rest of the year. Otherwise a busy year could push out the newest events.
 */
const HELD_SCAN = 100;
const HELD_RECENT_DAYS = 60;

type SearchFacets = Pick<EventSearch, "q" | "type" | "subtype" | "topic" | "city" | "mode" | "price">;

function facetParams(search: SearchFacets, institutionId: string | undefined) {
  return {
    p_q: search.q || null,
    p_type: search.type,
    p_subtype: search.subtype,
    p_topic: search.topic,
    p_city: search.city,
    p_institution: institutionId,
    p_mode: search.mode,
    p_free: search.price === "free" ? true : undefined,
  };
}

/** FR-DISC-8b: slugs of matching events that ended in the last year, most recently ended first. */
async function searchRecentlyHeld(search: SearchFacets, institutionId: string | undefined, now: Date): Promise<string[]> {
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS).toISOString();
  const windows = [
    { from: daysAgo(HELD_RECENT_DAYS), to: now.toISOString() },
    { from: daysAgo(RECENTLY_HELD_DAYS), to: daysAgo(HELD_RECENT_DAYS) },
  ];
  const held: { slug: string; ends_at: string }[] = [];
  for (const { from, to } of windows) {
    const { data, error } = await createPublicClient()
      .rpc("search_events", { ...facetParams(search, institutionId), p_from: from, p_to: to, p_limit: HELD_SCAN })
      .select("slug, ends_at")
      .lte("ends_at", now.toISOString())
      .order("ends_at", { ascending: false })
      .order("slug")
      .limit(HELD_LIMIT);
    if (error) {
      // The section is optional: upcoming results still show without it.
      console.error("searchRecentlyHeld failed:", error.code);
      break;
    }
    held.push(...((data ?? []) as { slug: string; ends_at: string }[]));
    if (held.length >= HELD_LIMIT) break;
  }
  return held
    .sort((a, b) => Date.parse(b.ends_at) - Date.parse(a.ends_at))
    .slice(0, HELD_LIMIT)
    .map(({ slug }) => slug);
}

export async function searchPublicEvents(search: EventSearch, options: EventSearchOptions | null) {
  const institution = options?.institutions.find(({ slug }) => slug === search.institution);
  const has = (items: Option[], slug?: string) => !slug || items.some((item) => item.slug === slug);
  if (search.institution && !options) return null;
  if ((search.institution && !institution) || (options && (
    !has(options.types, search.type) || !has(options.topics, search.topic) || !has(options.cities, search.city) ||
    !has(options.subtypes.filter(({ type }) => type === search.type), search.subtype)
  ))) return { events: [], held: [], next: null, landing: null };

  const now = new Date();
  const range = searchDateRange(search, now);
  const [{ data, error }, held] = await Promise.all([
    createPublicClient()
      .rpc("search_events", {
        ...facetParams(search, institution?.id),
        p_from: range.from,
        p_to: range.to,
        p_after_starts_at: search.after,
        p_after_id: search.afterId,
        p_limit: PAGE_SIZE + 1,
      })
      .select("id, slug, title, starts_at, ends_at")
      .order("starts_at")
      .order("id"),
    showHeldMatches(search) ? searchRecentlyHeld(search, institution?.id, now) : Promise.resolve([]),
  ]);

  if (error) {
    console.error("searchPublicEvents failed:", error.code);
    return null;
  }

  const rows = (data ?? []) as ResultRow[];
  const events = rows.slice(0, PAGE_SIZE);
  const last = events.at(-1);
  return {
    events,
    held,
    next: last && rows.length > PAGE_SIZE ? { after: last.starts_at, afterId: last.id } : null,
    landing: options ? searchLandingHref(search, now) : null,
  };
}
