import "server-only";
import { createPublicClient } from "@/lib/supabase/public";
import { listInstitutions } from "@/modules/institutions";
import { searchDateRange, searchLandingHref, type EventSearch } from "./search-params";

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

export async function searchPublicEvents(search: EventSearch, options: EventSearchOptions | null) {
  const institution = options?.institutions.find(({ slug }) => slug === search.institution);
  const has = (items: Option[], slug?: string) => !slug || items.some((item) => item.slug === slug);
  if (search.institution && !options) return null;
  if ((search.institution && !institution) || (options && (
    !has(options.types, search.type) || !has(options.topics, search.topic) || !has(options.cities, search.city) ||
    !has(options.subtypes.filter(({ type }) => type === search.type), search.subtype)
  ))) return { events: [], next: null, landing: null };

  const now = new Date();
  const range = searchDateRange(search, now);
  const { data, error } = await createPublicClient()
    .rpc("search_events", {
      p_q: search.q || null,
      p_type: search.type,
      p_subtype: search.subtype,
      p_topic: search.topic,
      p_city: search.city,
      p_institution: institution?.id,
      p_mode: search.mode,
      p_free: search.price === "free" ? true : undefined,
      p_from: range.from,
      p_to: range.to,
      p_after_starts_at: search.after,
      p_after_id: search.afterId,
      p_limit: PAGE_SIZE + 1,
    })
    .select("id, slug, title, starts_at, ends_at")
    .order("starts_at")
    .order("id");

  if (error) {
    console.error("searchPublicEvents failed:", error.code);
    return null;
  }

  const rows = (data ?? []) as ResultRow[];
  const events = rows.slice(0, PAGE_SIZE);
  const last = events.at(-1);
  return {
    events: events.map((event) => ({ ...event, ended: Date.parse(event.ends_at) < now.getTime() })),
    next: last && rows.length > PAGE_SIZE ? { after: last.starts_at, afterId: last.id } : null,
    landing: options ? searchLandingHref(search, now) : null,
  };
}
