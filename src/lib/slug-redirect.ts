import { publicEnv } from "./env";

/**
 * FR-SEO-7: when a page's handle changes, the database records `/p/old -> /p/new` in
 * `public.slug_redirects` (publicly readable). The middleware asks here before the route runs, so
 * the old URL answers 301 instead of a 404, with no redirect chain.
 */
const REDIRECTABLE = /^\/p\/[a-z0-9_]{3,30}$/;
/** Same shape the table enforces; checked again so a bad row can never redirect off-site. */
const SAFE_TARGET = /^\/[a-z0-9_/-]{1,200}$/;

export function isRedirectablePath(pathname: string): boolean {
  return REDIRECTABLE.test(pathname);
}

export function isSafeRedirectTarget(target: unknown): target is string {
  return typeof target === "string" && SAFE_TARGET.test(target) && !target.startsWith("//");
}

/** The new path for a moved page, or null (not moved, or the lookup failed: never block the page). */
export async function lookupSlugRedirect(pathname: string): Promise<string | null> {
  if (!isRedirectablePath(pathname)) return null;
  const env = publicEnv();
  const url = `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/slug_redirects?select=new_path&old_path=eq.${encodeURIComponent(pathname)}&limit=1`;
  try {
    const res = await fetch(url, {
      headers: {
        apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}`,
      },
      // @ts-expect-error - cf is a Cloudflare Worker specific property not in standard RequestInit
      cf: { cacheTtl: 300 },
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as { new_path?: unknown }[];
    const target = rows[0]?.new_path;
    return isSafeRedirectTarget(target) ? target : null;
  } catch (err) {
    console.error("slug redirect lookup failed", err);
    return null;
  }
}
