/**
 * Landing pages (FR-SEO-8, FR-SEO-9): the pure rules. Which facet combinations exist, their URLs,
 * when a page may be indexed, and which broader page it duplicates. No I/O here, so every rule is
 * unit-tested; the database side lives in landing-queries.ts.
 */

/** One facet value per field. Values are slugs from the admin-managed lists (months are `YYYY-MM`). */
export type LandingFilter = {
  type?: string;
  subtype?: string;
  city?: string;
  topic?: string;
  institution?: string;
  month?: string;
  online?: boolean;
};

/** The only combinations that get a page (FR-SEO-8). Anything else is a 404. */
export type LandingKind =
  | "type"
  | "subtype"
  | "city"
  | "online"
  | "type-city"
  | "topic"
  | "institution"
  | "month"
  | "type-city-month";

const FACETS = ["type", "subtype", "city", "topic", "institution", "month", "online"] as const;

export function landingKind(f: LandingFilter): LandingKind | null {
  const present = FACETS.filter((k) => f[k] !== undefined && f[k] !== false).join(",");
  switch (present) {
    case "type":
      return "type";
    case "type,subtype":
      return "subtype";
    case "city":
      return "city";
    case "online":
      return "online";
    case "type,city":
      return "type-city";
    case "topic":
      return "topic";
    case "institution":
      return "institution";
    case "month":
      return "month";
    case "type,city,month":
      return "type-city-month";
    default:
      return null;
  }
}

/** Site-relative URL of a landing page. Throws for a combination that has no page. */
export function landingPath(f: LandingFilter): string {
  const e = encodeURIComponent;
  switch (landingKind(f)) {
    case "type":
      return `/events/${e(f.type!)}`;
    case "subtype":
      return `/events/${e(f.type!)}/${e(f.subtype!)}`;
    case "city":
      return `/events/in/${e(f.city!)}`;
    case "online":
      return "/events/online";
    case "type-city":
      return `/events/${e(f.type!)}/in/${e(f.city!)}`;
    case "topic":
      return `/events/topic/${e(f.topic!)}`;
    case "institution":
      return `/i/${e(f.institution!)}`;
    case "month":
      return `/events/${e(f.month!)}`;
    case "type-city-month":
      return `/events/${e(f.type!)}/in/${e(f.city!)}/${e(f.month!)}`;
    default:
      throw new Error(`no landing page for ${JSON.stringify(f)}`);
  }
}

/** Facets whose intro paragraph is written by an admin (FR-ADM-13). Others use a templated intro. */
export function needsAdminCopy(kind: LandingKind): boolean {
  return ["type", "subtype", "city", "topic", "institution"].includes(kind);
}

/** Key of the `landing_copy` row for a page, or null when the page has no admin copy. */
export function landingCopyKey(f: LandingFilter): { facet: string; key: string } | null {
  switch (landingKind(f)) {
    case "type":
      return { facet: "type", key: f.type! };
    case "subtype":
      return { facet: "subtype", key: `${f.type}/${f.subtype}` };
    case "city":
      return { facet: "city", key: f.city! };
    case "topic":
      return { facet: "topic", key: f.topic! };
    case "institution":
      return { facet: "institution", key: f.institution! };
    default:
      return null;
  }
}

/**
 * Broader pages whose event list this page could duplicate (FR-SEO-9), broadest first. Only
 * combinations that actually have a page are returned.
 */
export function broaderFilters(f: LandingFilter): LandingFilter[] {
  switch (landingKind(f)) {
    case "subtype":
      return [{ type: f.type }];
    case "type-city":
      return [{ city: f.city }, { type: f.type }];
    case "type-city-month":
      return [{ type: f.type, city: f.city }, { month: f.month }];
    default:
      return [];
  }
}

// ---- Months ----------------------------------------------------------------------------------

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** A month page exists for 2024 up to two years ahead; anything else is a 404, not an empty page. */
export function isValidMonth(m: string, now: Date = new Date()): boolean {
  const match = MONTH_RE.exec(m);
  if (!match) return false;
  const year = Number(match[1]);
  return year >= 2024 && year <= now.getUTCFullYear() + 2;
}

export function shiftMonth(m: string, delta: number): string {
  const [y, mo] = m.split("-").map(Number);
  const index = y * 12 + (mo - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Previous/next month links worth crawling: only neighbours that actually have events (FR-SEO-9). */
export function neighbourMonths(
  month: string,
  withEvents: ReadonlySet<string>,
): { previous: string | null; next: string | null } {
  const previous = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  return {
    previous: withEvents.has(previous) ? previous : null,
    next: withEvents.has(next) ? next : null,
  };
}

/** Start (inclusive) and end (exclusive) of a month in Sri Lanka time, as timestamptz strings. */
export function monthRange(m: string): { from: string; to: string } {
  return { from: `${m}-01T00:00:00+05:30`, to: `${shiftMonth(m, 1)}-01T00:00:00+05:30` };
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function monthLabel(m: string): string {
  const [y, mo] = m.split("-").map(Number);
  return `${MONTH_NAMES[mo - 1]} ${y}`;
}

/** `YYYY-MM` of an instant, in Sri Lanka time (fixed +05:30). */
export function monthOf(iso: string): string {
  return new Date(new Date(iso).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 7);
}

// ---- Indexing --------------------------------------------------------------------------------

export const MIN_UPCOMING = 3;
export const MIN_PAST_12M = 5;
export const MIN_INTRO_WORDS = 80;

/** Words in markdown, ignoring link targets and formatting characters. */
export function wordCount(markdown: string | null | undefined): number {
  if (!markdown) return 0;
  const text = markdown
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~|-]+/g, " ");
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

export type IndexabilityInput = {
  kind: LandingKind;
  upcoming: number;
  past12m: number;
  introWords: number;
};

/**
 * FR-SEO-9: a page is indexable only with enough events (>= 3 upcoming or >= 5 in the past 12
 * months) and, for facets an admin writes copy for, an intro of at least 80 words. Everything else
 * renders `noindex, follow` and stays out of sitemaps.
 */
export function isIndexable({ kind, upcoming, past12m, introWords }: IndexabilityInput): boolean {
  const enoughEvents = upcoming >= MIN_UPCOMING || past12m >= MIN_PAST_12M;
  const enoughCopy = !needsAdminCopy(kind) || introWords >= MIN_INTRO_WORDS;
  return enoughEvents && enoughCopy;
}

export type ListCounts = { upcoming: number; past12m: number };

/**
 * A page whose list is identical to a broader page's points its canonical at that page. The child
 * list is a subset of the parent's, so equal counts mean equal lists.
 */
export function duplicatesParent(child: ListCounts, parent: ListCounts): boolean {
  return child.upcoming === parent.upcoming && child.past12m === parent.past12m;
}

// ---- Route segments and event facet links ----------------------------------------------------

export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * `/events/<segment>` is the online page, a month when it looks like one, else a type slug
 * (FR-SEO-8). One dynamic route serves all three, so none of them is prerendered at build time.
 */
export function filterForSegment(segment: string): LandingFilter | null {
  if (segment === "online") return { online: true };
  if (/^\d{4}-\d{2}$/.test(segment)) return { month: segment };
  return SLUG_RE.test(segment) ? { type: segment } : null;
}

export type EventFacets = {
  type: string;
  typeName: string;
  subtype: string | null;
  subtypeName: string | null;
  topics: { slug: string; name: string }[];
  city: string | null;
  cityName: string | null;
  institutionSlug: string | null;
  institutionName: string | null;
  mode: "in_person" | "online" | "hybrid";
  startsAt: string;
};

export type EventPathFacets = {
  type: string;
  subtype: string | null;
  city: string | null;
  topics: string[];
  institutionSlug: string | null;
  mode: "in_person" | "online" | "hybrid";
  startsAt: string;
};

/**
 * Every landing page whose list an event appears in. Used to tell IndexNow which landing URLs
 * changed when the event was published, edited, cancelled or removed (FR-SEO-14).
 */
export function landingPathsForEvent(e: EventPathFacets): string[] {
  const filters: LandingFilter[] = [{ type: e.type }];
  if (e.subtype) filters.push({ type: e.type, subtype: e.subtype });
  if (e.city) filters.push({ city: e.city }, { type: e.type, city: e.city });
  for (const topic of e.topics) filters.push({ topic });
  if (e.institutionSlug) filters.push({ institution: e.institutionSlug });
  if (e.mode !== "in_person") filters.push({ online: true });
  const month = monthOf(e.startsAt);
  if (isValidMonth(month)) {
    filters.push({ month });
    if (e.city) filters.push({ type: e.type, city: e.city, month });
  }
  return [...new Set(filters.map(landingPath))];
}

/**
 * FR-SEO-13: the landing pages an event links to (type, subtype, topic, city, institution, month),
 * shown as chips on the event page. Every value comes from an admin-managed list, so each link is a
 * real page; thin ones render `noindex, follow`, which still passes link equity.
 */
export function eventFacetLinks(e: EventFacets): { name: string; path: string }[] {
  const links: { name: string; path: string }[] = [{ name: e.typeName, path: landingPath({ type: e.type }) }];
  if (e.subtype && e.subtypeName) links.push({ name: e.subtypeName, path: landingPath({ type: e.type, subtype: e.subtype }) });
  for (const t of e.topics) links.push({ name: t.name, path: landingPath({ topic: t.slug }) });
  if (e.city && e.cityName) links.push({ name: e.cityName, path: landingPath({ city: e.city }) });
  if (e.mode !== "in_person") links.push({ name: "Online", path: landingPath({ online: true }) });
  if (e.institutionSlug && e.institutionName) links.push({ name: e.institutionName, path: landingPath({ institution: e.institutionSlug }) });
  const month = monthOf(e.startsAt);
  if (isValidMonth(month)) links.push({ name: monthLabel(month), path: landingPath({ month }) });
  return links;
}
