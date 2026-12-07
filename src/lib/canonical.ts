import { PROD_ORIGIN } from "./robots-headers";

/**
 * FR-SEO-7: one URL per page. Public, indexable routes use lowercase ASCII paths without a
 * trailing slash and without tracking parameters; everything else 301s to that form.
 */
const CANONICAL_PREFIXES = ["/e", "/p", "/events", "/i"] as const;

const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "gbraid",
  "wbraid",
  "dclid",
  "msclkid",
  "yclid",
  "ttclid",
  "twclid",
  "igshid",
  "mc_cid",
  "mc_eid",
  "_ga",
]);

function isTrackingParam(name: string): boolean {
  const key = name.toLowerCase();
  return key.startsWith("utm_") || TRACKING_PARAMS.has(key);
}

/** True for paths that follow the canonical-form rules (event, page, landing, institution). */
export function isCanonicalPath(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  return CANONICAL_PREFIXES.some((p) => lower === p || lower.startsWith(`${p}/`));
}

/**
 * Returns the path + query a request should be 301-redirected to, or null when the URL is already
 * canonical (or is not a canonical-form route). Remaining query parameters keep their order.
 */
export function canonicalRedirectTarget(pathname: string, search: string): string | null {
  if (!isCanonicalPath(pathname)) return null;

  const path = pathname.toLowerCase().replace(/\/{2,}/g, "/").replace(/\/+$/, "") || "/";

  const params = new URLSearchParams(search);
  const kept = new URLSearchParams();
  for (const [name, value] of params) {
    if (!isTrackingParam(name)) kept.append(name, value);
  }
  const query = kept.toString();
  const target = query ? `${path}?${query}` : path;

  const current = search && search !== "?" ? `${pathname}${search}` : pathname;
  return target === current ? null : target;
}

/**
 * FR-SEO-7 for every other route: next.config.ts turns off Next's own trailing-slash redirect (a
 * 308), so `/privacy/` would otherwise answer 200 next to `/privacy`. Only the trailing slashes
 * change here; case and query stay as they are. Returns null when there is nothing to strip.
 */
export function trailingSlashRedirectTarget(pathname: string, search: string): string | null {
  if (pathname === "/" || !pathname.endsWith("/")) return null;
  const path = pathname.replace(/\/+$/, "") || "/";
  return search && search !== "?" ? `${path}${search}` : path;
}

/** Absolute canonical URL on the production origin (FR-SEO-7). `path` starts with "/". */
export function canonicalUrl(path: string): string {
  return `${PROD_ORIGIN}${path === "/" ? "" : path}`;
}
