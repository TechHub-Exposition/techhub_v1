import "server-only";

/**
 * Site analytics for /admin/analytics (SRS FR-ADM-14). The numbers come from Cloudflare Web
 * Analytics (the cookieless beacon on prod pages), read through Cloudflare's GraphQL Analytics API.
 * Nothing is stored in Postgres.
 *
 * Config (Worker secrets on `techhub`, runbook docs/runbooks/web-analytics.md):
 *   CF_ANALYTICS_API_TOKEN  API token with only "Account > Account Analytics > Read".
 *   CF_ANALYTICS_ACCOUNT_ID the account that holds the Web Analytics site.
 * The host filter is NEXT_PUBLIC_SITE_URL's hostname.
 *
 * Cost on Workers Free: one GraphQL subrequest per range per CACHE_SECONDS, cached in the Workers
 * Cache API (free, no KV writes). Admin pages are dynamic anyway, so this adds no ISR writes.
 */

const ENDPOINT = "https://api.cloudflare.com/client/v4/graphql";
const CACHE_SECONDS = 900;
const TOP_N = 10;

export const ANALYTICS_RANGES = { "7d": 7, "30d": 30 } as const;
export type AnalyticsRange = keyof typeof ANALYTICS_RANGES;

export type Ranked = { label: string; visits: number };
export type SiteAnalytics = {
  from: string;
  to: string;
  visits: number;
  pageViews: number;
  daily: { date: string; visits: number; pageViews: number }[];
  pages: Ranked[];
  referrers: Ranked[];
  countries: Ranked[];
  devices: Ranked[];
  fetchedAt: string;
};

export type AnalyticsResult =
  | { ok: true; data: SiteAnalytics }
  | { ok: false; reason: "not_configured" | "unavailable" };

// bot: 0 drops pageloads Cloudflare flags as automated. Cloudflare refuses ranges over ~31 days.
const QUERY = /* GraphQL */ `
  query SiteAnalytics($account: string!, $host: string!, $from: Date!, $to: Date!) {
    viewer {
      accounts(filter: { accountTag: $account }) {
        total: rumPageloadEventsAdaptiveGroups(
          limit: 1
          filter: { requestHost: $host, date_geq: $from, date_leq: $to, bot: 0 }
        ) {
          count
          sum { visits }
        }
        daily: rumPageloadEventsAdaptiveGroups(
          limit: 40
          filter: { requestHost: $host, date_geq: $from, date_leq: $to, bot: 0 }
          orderBy: [date_ASC]
        ) {
          count
          sum { visits }
          dimensions { date }
        }
        pages: rumPageloadEventsAdaptiveGroups(
          limit: ${TOP_N}
          filter: { requestHost: $host, date_geq: $from, date_leq: $to, bot: 0 }
          orderBy: [sum_visits_DESC]
        ) {
          sum { visits }
          dimensions { requestPath }
        }
        referrers: rumPageloadEventsAdaptiveGroups(
          limit: ${TOP_N + 1}
          filter: { requestHost: $host, date_geq: $from, date_leq: $to, bot: 0 }
          orderBy: [sum_visits_DESC]
        ) {
          sum { visits }
          dimensions { refererHost }
        }
        countries: rumPageloadEventsAdaptiveGroups(
          limit: ${TOP_N}
          filter: { requestHost: $host, date_geq: $from, date_leq: $to, bot: 0 }
          orderBy: [sum_visits_DESC]
        ) {
          sum { visits }
          dimensions { countryName }
        }
        devices: rumPageloadEventsAdaptiveGroups(
          limit: 4
          filter: { requestHost: $host, date_geq: $from, date_leq: $to, bot: 0 }
          orderBy: [sum_visits_DESC]
        ) {
          sum { visits }
          dimensions { deviceType }
        }
      }
    }
  }
`;

type Group = { count?: number; sum?: { visits?: number }; dimensions?: Record<string, string> };
type Account = Partial<Record<"total" | "daily" | "pages" | "referrers" | "countries" | "devices", Group[]>>;
type GraphqlBody = { data?: { viewer?: { accounts?: Account[] } } | null; errors?: { message: string }[] | null };

/** UTC calendar dates covering the last `days` days, today included. */
export function dateRange(days: number, now: Date): { from: string; to: string } {
  const to = now.toISOString().slice(0, 10);
  const from = new Date(now.getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  return { from, to };
}

function ranked(groups: Group[] | undefined, key: string, ownHost: string): Ranked[] {
  return (groups ?? [])
    .map((g) => ({ label: g.dimensions?.[key] ?? "", visits: g.sum?.visits ?? 0 }))
    .filter((r) => r.visits > 0 && !(key === "refererHost" && r.label === ownHost))
    .slice(0, TOP_N);
}

/** Turns the GraphQL answer into the page's shape. Exported for tests. */
export function shapeAnalytics(account: Account, range: { from: string; to: string }, host: string, now: Date): SiteAnalytics {
  const total = account.total?.[0];
  return {
    ...range,
    visits: total?.sum?.visits ?? 0,
    pageViews: total?.count ?? 0,
    daily: (account.daily ?? []).map((g) => ({
      date: g.dimensions?.date ?? "",
      visits: g.sum?.visits ?? 0,
      pageViews: g.count ?? 0,
    })),
    pages: ranked(account.pages, "requestPath", host),
    // Visits with no referrer (typed URL, app, some in-app browsers) come back as "".
    referrers: ranked(account.referrers, "refererHost", host),
    countries: ranked(account.countries, "countryName", host),
    devices: ranked(account.devices, "deviceType", host),
    fetchedAt: now.toISOString(),
  };
}

function siteHost(): string | null {
  try {
    return new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "").hostname;
  } catch {
    return null;
  }
}

/** Workers Cache API (Cloudflare-only; absent under `next dev`, where every call fetches). */
function edgeCache(): Cache | null {
  const storage = (globalThis as { caches?: CacheStorage & { default?: Cache } }).caches;
  return storage?.default ?? null;
}

/**
 * Callers MUST have checked isCurrentUserAdmin() first: this uses a server credential, so
 * Postgres RLS does not protect it.
 */
export async function getSiteAnalytics(range: AnalyticsRange, now = new Date()): Promise<AnalyticsResult> {
  const token = process.env.CF_ANALYTICS_API_TOKEN;
  const account = process.env.CF_ANALYTICS_ACCOUNT_ID;
  const host = siteHost();
  if (!token || !account || !host) return { ok: false, reason: "not_configured" };

  const dates = dateRange(ANALYTICS_RANGES[range], now);
  // Synthetic key: never fetched, only used to address the cache entry. Contains no secret.
  const cacheKey = new Request(`https://${host}/__admin-analytics/v1/${range}/${dates.to}`);
  const cache = edgeCache();

  try {
    const hit = await cache?.match(cacheKey);
    if (hit) return { ok: true, data: (await hit.json()) as SiteAnalytics };
  } catch {
    // A cache failure only costs a fresh fetch.
  }

  let body: GraphqlBody;
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: QUERY, variables: { account, host, ...dates } }),
      cache: "no-store",
    });
    body = (await res.json()) as GraphqlBody;
    if (!res.ok || body.errors?.length) {
      console.error("analytics: Cloudflare GraphQL error", res.status, body.errors?.[0]?.message);
      return { ok: false, reason: "unavailable" };
    }
  } catch (err) {
    console.error("analytics: Cloudflare GraphQL request failed", err);
    return { ok: false, reason: "unavailable" };
  }

  const data = shapeAnalytics(body.data?.viewer?.accounts?.[0] ?? {}, dates, host, now);
  try {
    await cache?.put(
      cacheKey,
      new Response(JSON.stringify(data), {
        headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${CACHE_SECONDS}` },
      }),
    );
  } catch {
    // Not cached: the next admin view fetches again.
  }
  return { ok: true, data };
}
