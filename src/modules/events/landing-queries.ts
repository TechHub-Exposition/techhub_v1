import "server-only";
import { cache } from "react";
import { messages } from "@/lib/messages/en";
import { createPublicClient } from "@/lib/supabase/public";
import { formatEventDate } from "./format";
import {
  broaderFilters,
  duplicatesParent,
  isIndexable,
  isValidMonth,
  landingCopyKey,
  landingKind,
  landingPath,
  monthLabel,
  monthRange,
  neighbourMonths,
  shiftMonth,
  wordCount,
  type LandingFilter,
  type LandingKind,
  type ListCounts,
} from "./landing";
import { landingTitleTag } from "@/lib/seo-meta";
import { EVENT_CARD_SELECT, mapCardRow, type EventSummary, type RawCardRow } from "./queries";

type Db = ReturnType<typeof createPublicClient>;

export type LandingLink = { name: string; path: string };
export type LandingLinkGroup = { heading: string; links: LandingLink[] };
export type LandingCrumb = { name: string; path?: string };

export type LandingPageData = {
  kind: LandingKind;
  path: string;
  h1: string;
  /** FR-SEO-2 title tag, `{Subject} in {City} · {Month Year} | Techhub`. */
  metaTitle: string;
  /** Type and subtype for the templated Open Graph image (FR-SEO-3). */
  ogParams: { type?: string; subtype?: string };
  breadcrumbs: LandingCrumb[];
  /** Admin-written intro (markdown), when one exists. Rendered with SafeMarkdown. */
  introMd: string | null;
  /** Templated intro with live facts, shown when there is no admin copy and for month/combo pages. */
  introFacts: string;
  upcoming: LandingEvent[];
  past: LandingEvent[];
  upcomingCount: number;
  past12mCount: number;
  /** FR-SEO-9: false renders `noindex, follow` and keeps the page out of sitemaps. */
  indexable: boolean;
  /** Absolute-path canonical: the broader page when this list duplicates it, else this page. */
  canonicalPath: string;
  related: LandingLinkGroup[];
};

const LIST_UPCOMING = 60;
const LIST_PAST = 24;
const AGGREGATE_LIMIT = 500;
const DAY_MS = 86_400_000;

// ---- Filtering -------------------------------------------------------------------------------

// supabase-js builder types nest too deeply to be written as a generic constraint (TS2589), so the
// filter helper takes and returns the builder loosely. Every call site still gets typed results
// through the casts on `data`.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Builder = any;

type ResolvedFilter = { filter: LandingFilter; institutionId: string | null };

/** Public, non-cancelled, non-removed events matching the facets (RLS already hides the rest). */
function applyFilter(query: Builder, { filter, institutionId }: ResolvedFilter): Builder {
  let q = query.eq("status", "approved").is("cancelled_at", null).is("removed_at", null);
  if (filter.type) q = q.eq("type", filter.type);
  if (filter.subtype) q = q.eq("subtype", filter.subtype);
  if (filter.city) q = q.eq("city", filter.city);
  if (filter.topic) q = q.contains("topics", [filter.topic]);
  if (filter.online) q = q.in("mode", ["online", "hybrid"]);
  if (institutionId) q = q.eq("host_institution_id", institutionId);
  if (filter.month) {
    const { from, to } = monthRange(filter.month);
    q = q.gte("starts_at", from).lt("starts_at", to);
  }
  return q;
}

const iso = (ms: number) => new Date(ms).toISOString();

// ---- Facet resolution ------------------------------------------------------------------------

type Labels = {
  type?: string;
  subtype?: string;
  city?: string;
  topic?: string;
  institution?: string;
};

async function nameOf(
  db: Db,
  table: "event_types" | "cities" | "topics",
  slug: string,
): Promise<string | null> {
  const { data, error } = await db.from(table).select("name").eq("slug", slug).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as { name: string } | null)?.name ?? null;
}

/**
 * FR-SEO-8: facet values must come from the admin-managed lists. Returns null for anything else,
 * which the route turns into a 404. Throws on database errors so ISR keeps the last good page.
 */
async function resolve(
  db: Db,
  filter: LandingFilter,
): Promise<{ resolved: ResolvedFilter; labels: Labels } | null> {
  if (landingKind(filter) === null) return null;
  if (filter.month && !isValidMonth(filter.month)) return null;

  const labels: Labels = {};
  let institutionId: string | null = null;
  const missing = { v: false };
  const need = <T>(value: T | null): T | null => {
    if (value === null) missing.v = true;
    return value;
  };

  await Promise.all([
    filter.type
      ? nameOf(db, "event_types", filter.type).then((n) => (labels.type = need(n) ?? undefined))
      : null,
    filter.city
      ? nameOf(db, "cities", filter.city).then((n) => (labels.city = need(n) ?? undefined))
      : null,
    filter.topic
      ? nameOf(db, "topics", filter.topic).then((n) => (labels.topic = need(n) ?? undefined))
      : null,
    filter.type && filter.subtype
      ? db
          .from("event_subtypes")
          .select("name")
          .eq("type", filter.type)
          .eq("slug", filter.subtype)
          .maybeSingle()
          .then(({ data, error }) => {
            if (error) throw new Error(error.message);
            labels.subtype = need((data as { name: string } | null)?.name ?? null) ?? undefined;
          })
      : null,
    filter.institution
      ? db
          .from("institutions")
          .select("id, name")
          .eq("slug", filter.institution)
          .maybeSingle()
          .then(({ data, error }) => {
            if (error) throw new Error(error.message);
            const row = data as { id: string; name: string } | null;
            institutionId = row?.id ?? null;
            labels.institution = need(row?.name ?? null) ?? undefined;
          })
      : null,
  ]);

  if (missing.v) return null;
  return { resolved: { filter, institutionId }, labels };
}

// ---- Counts and lists ------------------------------------------------------------------------

async function countOf(db: Db, r: ResolvedFilter, range: "upcoming" | "past12m"): Promise<number> {
  const now = Date.now();
  let q = applyFilter(db.from("events").select("id", { count: "exact", head: true }), r);
  q = range === "upcoming"
    ? q.gte("ends_at", iso(now))
    : q.lt("ends_at", iso(now)).gte("ends_at", iso(now - 365 * DAY_MS));
  const { count, error } = await q;
  if (error) throw new Error(error.message);
  return count ?? 0;
}

async function countsOf(db: Db, r: ResolvedFilter): Promise<ListCounts> {
  const [upcoming, past12m] = await Promise.all([countOf(db, r, "upcoming"), countOf(db, r, "past12m")]);
  return { upcoming, past12m };
}

/** Counts for the filter's own page; memoised per request so parent lookups are not repeated. */
const countsForFilter = cache(async (key: string): Promise<ListCounts | null> => {
  const db = createPublicClient();
  const found = await resolve(db, JSON.parse(key) as LandingFilter);
  return found ? countsOf(db, found.resolved) : null;
});

type ListRow = RawCardRow & {
  topics: string[];
  ends_at: string;
  type: string;
  cover_path: string | null;
  mode: string | null;
  event_type: { name: string } | null;
  event_city: { name: string } | null;
};
const LIST_SELECT = `${EVENT_CARD_SELECT}, topics, ends_at, type, cover_path, mode, event_type:event_types(name), event_city:cities(name)`;

/** A listed event with what its card shows: cover or poster, type, and where it happens. */
export type LandingEvent = EventSummary & {
  type: string;
  typeName: string;
  coverPath: string | null;
  mode: string | null;
  cityName: string | null;
};

function mapListRow(row: ListRow): LandingEvent {
  return {
    ...mapCardRow(row),
    type: row.type,
    typeName: row.event_type?.name ?? row.type,
    coverPath: row.cover_path,
    mode: row.mode,
    cityName: row.event_city?.name ?? null,
  };
}

async function listEvents(db: Db, r: ResolvedFilter, range: "upcoming" | "past") {
  const now = Date.now();
  const windowed = !r.filter.month; // a month page shows everything in that month
  let q = applyFilter(db.from("events").select(LIST_SELECT), r);
  if (range === "upcoming") {
    q = q.gte("ends_at", iso(now));
  } else {
    q = q.lt("ends_at", iso(now));
    if (windowed) q = q.gte("ends_at", iso(now - 365 * DAY_MS));
  }
  const { data, error } = await q
    .order("starts_at", { ascending: range === "upcoming" })
    .limit(range === "upcoming" ? LIST_UPCOMING : LIST_PAST);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as ListRow[];
}

// ---- Duplicate detection (FR-SEO-9) ----------------------------------------------------------

/** Follows "identical list" links to the broadest page that shows the same events. */
async function canonicalFilter(filter: LandingFilter, own: ListCounts, depth = 0): Promise<LandingFilter> {
  if (depth > 3) return filter;
  for (const parent of broaderFilters(filter)) {
    const parentCounts = await countsForFilter(JSON.stringify(parent));
    if (parentCounts && duplicatesParent(own, parentCounts)) {
      return canonicalFilter(parent, parentCounts, depth + 1);
    }
  }
  return filter;
}

// ---- Page assembly ---------------------------------------------------------------------------

function tally(values: (string | null | undefined)[]): string[] {
  const counts = new Map<string, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k);
}

const SUBJECT: Record<LandingKind, (l: Labels, f: LandingFilter) => string> = {
  type: (l) => `${l.type} events`,
  subtype: (l) => `${l.subtype} events`,
  city: (l) => `tech events in ${l.city}`,
  online: () => "online tech events",
  "type-city": (l) => `${l.type} events in ${l.city}`,
  topic: (l) => `${l.topic} events`,
  institution: (l) => `tech events at ${l.institution}`,
  month: (_l, f) => `tech events in ${monthLabel(f.month!)}`,
  "type-city-month": (l, f) => `${l.type} events in ${l.city} in ${monthLabel(f.month!)}`,
};

/** FR-SEO-2: the pieces of the landing title tag, from the facet labels. */
function titleParts(kind: LandingKind, l: Labels, f: LandingFilter): { subject: string; city?: string; month?: string } {
  switch (kind) {
    case "type": return { subject: l.type! };
    case "subtype": return { subject: l.subtype! };
    case "city": return { subject: "Tech events", city: l.city };
    case "online": return { subject: "Online tech events" };
    case "type-city": return { subject: l.type!, city: l.city };
    case "topic": return { subject: `${l.topic} events` };
    case "institution": return { subject: `Tech events at ${l.institution}` };
    case "month": return { subject: "Tech events", month: monthLabel(f.month!) };
    case "type-city-month": return { subject: l.type!, city: l.city, month: monthLabel(f.month!) };
  }
}

function h1For(kind: LandingKind, l: Labels, f: LandingFilter): string {
  const h = messages.landing.h1;
  switch (kind) {
    case "type": return h.type(l.type!);
    case "subtype": return h.typeSubtype(l.subtype!, l.type!);
    case "city": return h.city(l.city!);
    case "online": return h.online;
    case "type-city": return h.typeCity(l.type!, l.city!);
    case "topic": return h.topic(l.topic!);
    case "institution": return h.institution(l.institution!);
    case "month": return h.month(monthLabel(f.month!));
    case "type-city-month": return h.typeCityMonth(l.type!, l.city!, monthLabel(f.month!));
  }
}

/** FR-SEO-12: Home › Type › Subtype, or Home › Events in {City} for city pages. */
function breadcrumbsFor(kind: LandingKind, l: Labels, f: LandingFilter, h1: string): LandingCrumb[] {
  const home: LandingCrumb = { name: messages.landing.breadcrumbHome, path: "/" };
  switch (kind) {
    case "type": return [home, { name: l.type! }];
    case "subtype": return [home, { name: l.type!, path: landingPath({ type: f.type }) }, { name: l.subtype! }];
    case "city": return [home, { name: messages.landing.breadcrumbCity(l.city!) }];
    case "type-city":
      return [home, { name: l.type!, path: landingPath({ type: f.type }) }, { name: messages.landing.breadcrumbCity(l.city!) }];
    case "type-city-month":
      return [
        home,
        { name: l.type!, path: landingPath({ type: f.type }) },
        { name: messages.landing.breadcrumbCity(l.city!), path: landingPath({ type: f.type, city: f.city }) },
        { name: monthLabel(f.month!) },
      ];
    default: return [home, { name: h1 }];
  }
}

async function relatedLinks(db: Db, r: ResolvedFilter, labels: Labels, kind: LandingKind): Promise<LandingLinkGroup[]> {
  const f = r.filter;
  const groups: LandingLinkGroup[] = [];
  const L = messages.landing;

  const names = async (table: "event_types" | "cities" | "topics", slugs: string[]) => {
    if (slugs.length === 0) return new Map<string, string>();
    const { data, error } = await db.from(table).select("slug, name").in("slug", slugs);
    if (error) throw new Error(error.message);
    return new Map((data as { slug: string; name: string }[]).map((x) => [x.slug, x.name]));
  };

  /** Most common values of `column` among this page's events, for "other cities" style links. */
  const topValues = async (column: "city" | "type", scope: ResolvedFilter, exclude?: string) => {
    const { data, error } = await applyFilter(db.from("events").select(column), scope)
      .gte("ends_at", iso(Date.now()))
      .limit(AGGREGATE_LIMIT);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as unknown as Record<string, string | null>[];
    return tally(rows.map((x) => x[column])).filter((v) => v !== exclude).slice(0, 8);
  };

  if (kind === "type") {
    const [{ data: subs, error }, cities] = await Promise.all([
      db.from("event_subtypes").select("slug, name").eq("type", f.type!).order("sort"),
      topValues("city", { filter: { type: f.type }, institutionId: null }),
    ]);
    if (error) throw new Error(error.message);
    const subtypes = (subs ?? []) as { slug: string; name: string }[];
    if (subtypes.length) {
      groups.push({ heading: L.moreSubtypes(labels.type!), links: subtypes.map((s) => ({ name: s.name, path: landingPath({ type: f.type, subtype: s.slug }) })) });
    }
    const cityNames = await names("cities", cities);
    if (cities.length) {
      groups.push({ heading: L.sameTypeOtherCities(labels.type!), links: cities.map((c) => ({ name: cityNames.get(c) ?? c, path: landingPath({ type: f.type, city: c }) })) });
    }
  } else if (kind === "subtype") {
    const { data: subs, error } = await db.from("event_subtypes").select("slug, name").eq("type", f.type!).neq("slug", f.subtype!).order("sort");
    if (error) throw new Error(error.message);
    groups.push({
      heading: L.moreSubtypes(labels.type!),
      links: [
        { name: labels.type!, path: landingPath({ type: f.type }) },
        ...((subs ?? []) as { slug: string; name: string }[]).map((s) => ({ name: s.name, path: landingPath({ type: f.type, subtype: s.slug }) })),
      ],
    });
  } else if (kind === "type-city") {
    const cities = await topValues("city", { filter: { type: f.type }, institutionId: null }, f.city);
    const cityNames = await names("cities", cities);
    groups.push({
      heading: L.sameTypeOtherCities(labels.type!),
      links: [
        { name: labels.type!, path: landingPath({ type: f.type }) },
        { name: labels.city!, path: landingPath({ city: f.city }) },
        ...cities.map((c) => ({ name: cityNames.get(c) ?? c, path: landingPath({ type: f.type, city: c }) })),
      ],
    });
  } else if (kind === "city" || kind === "online") {
    const types = await topValues("type", r);
    const typeNames = await names("event_types", types);
    if (types.length) {
      groups.push({
        heading: L.browseTypes,
        links: types.map((t) => ({
          name: typeNames.get(t) ?? t,
          path: kind === "city" ? landingPath({ type: t, city: f.city }) : landingPath({ type: t }),
        })),
      });
    }
  } else if (kind === "month" || kind === "type-city-month") {
    const base = { type: f.type, city: f.city };
    const hasEvents = async (m: string): Promise<boolean> => {
      const { count, error } = await applyFilter(
        db.from("events").select("id", { count: "exact", head: true }),
        { ...r, filter: { ...f, month: m } },
      );
      if (error) throw new Error(error.message);
      return (count ?? 0) > 0;
    };
    const candidates = [shiftMonth(f.month!, -1), shiftMonth(f.month!, 1)].filter((m) => isValidMonth(m));
    const flags = await Promise.all(candidates.map(hasEvents));
    const nb = neighbourMonths(f.month!, new Set(candidates.filter((_, i) => flags[i])));
    const links: LandingLink[] = [];
    if (nb.previous) links.push({ name: `${L.previousMonth}: ${monthLabel(nb.previous)}`, path: landingPath({ ...base, month: nb.previous }) });
    if (nb.next) links.push({ name: `${L.nextMonth}: ${monthLabel(nb.next)}`, path: landingPath({ ...base, month: nb.next }) });
    if (kind === "type-city-month") links.push({ name: `${labels.type} in ${labels.city}`, path: landingPath({ type: f.type, city: f.city }) });
    groups.push({ heading: L.relatedHeading, links });
  }
  return groups.filter((g) => g.links.length > 0);
}

/**
 * Everything a landing page needs, or null when the facets don't name a real page (404).
 * Reads with the cookie-less client only, so the result is safe for ISR (rule 7).
 */
async function buildLandingPage(filter: LandingFilter): Promise<LandingPageData | null> {
  const db = createPublicClient();
  const kind = landingKind(filter);
  if (kind === null) return null;
  const found = await resolve(db, filter);
  if (!found) return null;
  const { resolved, labels } = found;

  const fetchCopy = async (f: LandingFilter): Promise<string | null> => {
    const key = landingCopyKey(f);
    if (!key) return null;
    const { data, error } = await db
      .from("landing_copy")
      .select("intro_md")
      .eq("facet", key.facet)
      .eq("key", key.key)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as { intro_md: string } | null)?.intro_md?.trim() || null;
  };

  const [counts, upcomingRows, pastRows, introMd, topicRows] = await Promise.all([
    countsOf(db, resolved),
    listEvents(db, resolved, "upcoming"),
    listEvents(db, resolved, "past"),
    fetchCopy(filter),
    db.from("topics").select("slug, name"),
  ]);
  if (topicRows.error) throw new Error(topicRows.error.message);

  const canonical = await canonicalFilter(filter, counts);
  const canonicalPath = landingPath(canonical);
  const path = landingPath(filter);
  const indexableOn = (k: LandingKind, copy: string | null) =>
    isIndexable({ kind: k, upcoming: counts.upcoming, past12m: counts.past12m, introWords: wordCount(copy) });
  let indexable = indexableOn(kind, introMd);
  // A duplicate must not say "index" while pointing its canonical at a page that says "noindex".
  if (indexable && canonicalPath !== path) {
    indexable = indexableOn(landingKind(canonical)!, await fetchCopy(canonical));
  }

  const topicName = new Map(((topicRows.data ?? []) as { slug: string; name: string }[]).map((t) => [t.slug, t.name]));
  const all = [...upcomingRows, ...pastRows];
  const next = upcomingRows[0];
  const L = messages.landing;
  const facts = [
    L.introCounts(SUBJECT[kind](labels, filter), counts.upcoming, counts.past12m),
    next ? L.introNext(next.title, formatEventDate(next.starts_at)) : "",
    tally(all.map((e) => mapCardRow(e).hostName)).slice(0, 3).length
      ? L.introHosts(L.joinList(tally(all.map((e) => mapCardRow(e).hostName)).slice(0, 3)))
      : "",
    tally(all.flatMap((e) => e.topics ?? [])).length
      ? L.introTopics(L.joinList(tally(all.flatMap((e) => e.topics ?? [])).slice(0, 3).map((t) => topicName.get(t) ?? t)))
      : "",
  ].filter(Boolean);

  const h1 = h1For(kind, labels, filter);
  return {
    kind,
    path,
    h1,
    metaTitle: landingTitleTag(titleParts(kind, labels, filter)),
    ogParams: { type: filter.type, subtype: filter.subtype },
    breadcrumbs: breadcrumbsFor(kind, labels, filter, h1),
    introMd,
    introFacts: facts.join(" "),
    upcoming: upcomingRows.map(mapListRow),
    past: pastRows.map(mapListRow),
    upcomingCount: counts.upcoming,
    past12mCount: counts.past12m,
    indexable,
    canonicalPath,
    related: await relatedLinks(db, resolved, labels, kind),
  };
}

/** `generateMetadata` and the page both call this; the per-request cache keeps it to one build. */
const cachedLandingPage = cache((key: string) => buildLandingPage(JSON.parse(key) as LandingFilter));

export function getLandingPage(filter: LandingFilter): Promise<LandingPageData | null> {
  return cachedLandingPage(JSON.stringify(filter));
}

// ---- Hubs for the home page and footer (FR-SEO-13) -------------------------------------------

export type HubLinks = { types: LandingLink[]; cities: LandingLink[]; topics: LandingLink[] };

const TOP_N = 6;

/**
 * Every indexable type hub plus the busiest indexable cities and topics. One events query and
 * three small lookups, so it is cheap enough to render on every cached public page.
 */
export async function getHubLinks(): Promise<HubLinks> {
  try {
    return await buildHubLinks();
  } catch (err) {
    console.error("getHubLinks failed:", err);
    // Same rule as listUpcomingEvents: the build has no database, so prerender without hub links.
    // At request time the error propagates and ISR keeps serving the last good page.
    if (process.env.NEXT_PHASE === "phase-production-build") return { types: [], cities: [], topics: [] };
    throw err;
  }
}

async function buildHubLinks(): Promise<HubLinks> {
  const db = createPublicClient();
  const now = Date.now();
  const [events, types, cities, topics, copy] = await Promise.all([
    db
      .from("events")
      .select("type, city, topics, ends_at")
      .eq("status", "approved")
      .is("cancelled_at", null)
      .is("removed_at", null)
      .gte("ends_at", iso(now - 365 * DAY_MS))
      .limit(2000),
    db.from("event_types").select("slug, name").order("sort"),
    db.from("cities").select("slug, name"),
    db.from("topics").select("slug, name"),
    db.from("landing_copy").select("facet, key, intro_md").in("facet", ["type", "city", "topic"]),
  ]);
  for (const r of [events, types, cities, topics, copy]) if (r.error) throw new Error(r.error.message);

  const words = new Map(
    ((copy.data ?? []) as { facet: string; key: string; intro_md: string }[]).map((c) => [`${c.facet}:${c.key}`, wordCount(c.intro_md)]),
  );
  const tallies = { type: new Map<string, ListCounts>(), city: new Map<string, ListCounts>(), topic: new Map<string, ListCounts>() };
  const bump = (m: Map<string, ListCounts>, key: string | null, upcoming: boolean) => {
    if (!key) return;
    const c = m.get(key) ?? { upcoming: 0, past12m: 0 };
    if (upcoming) c.upcoming += 1; else c.past12m += 1;
    m.set(key, c);
  };
  for (const e of (events.data ?? []) as { type: string; city: string | null; topics: string[]; ends_at: string }[]) {
    const upcoming = new Date(e.ends_at).getTime() >= now;
    bump(tallies.type, e.type, upcoming);
    bump(tallies.city, e.city, upcoming);
    for (const t of e.topics ?? []) bump(tallies.topic, t, upcoming);
  }

  const pick = (
    facet: "type" | "city" | "topic",
    rows: { slug: string; name: string }[],
    limit: number,
  ): LandingLink[] =>
    rows
      .map((row) => ({ row, c: tallies[facet].get(row.slug) ?? { upcoming: 0, past12m: 0 } }))
      .filter(({ row, c }) =>
        isIndexable({ kind: facet, upcoming: c.upcoming, past12m: c.past12m, introWords: words.get(`${facet}:${row.slug}`) ?? 0 }),
      )
      .sort((a, b) => b.c.upcoming - a.c.upcoming || a.row.name.localeCompare(b.row.name))
      .slice(0, limit)
      .map(({ row }) => ({ name: row.name, path: landingPath({ [facet]: row.slug }) }));

  return {
    types: pick("type", (types.data ?? []) as { slug: string; name: string }[], Number.POSITIVE_INFINITY),
    cities: pick("city", (cities.data ?? []) as { slug: string; name: string }[], TOP_N),
    topics: pick("topic", (topics.data ?? []) as { slug: string; name: string }[], TOP_N),
  };
}

