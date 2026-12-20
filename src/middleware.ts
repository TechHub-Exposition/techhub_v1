import { NextResponse, type NextRequest } from "next/server";
import { canonicalRedirectTarget, trailingSlashRedirectTarget } from "@/lib/canonical";
import { comingSoonGate } from "@/lib/coming-soon";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { robotsHeaders } from "@/lib/robots-headers";
import { lookupSlugRedirect } from "@/lib/slug-redirect";
import { baseSecurityHeaders, buildStaticCsp } from "@/lib/security-headers";
import { updateSession } from "@/lib/supabase/middleware";

// Edge `middleware` is kept on purpose instead of Next 16's Node `proxy`: OpenNext for
// Cloudflare marks Node middleware as experimental. See docs/decisions/0001-opennext-spike.md.
export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Pre-launch gate, first so gated visitors cost no slug lookup. Off unless the Worker secret
  // COMING_SOON_KEY is set (prod only); COMING_SOON_LAUNCH_AT moves the countdown.
  // docs/runbooks/coming-soon.md.
  const gated = await comingSoonGate(request, process.env.COMING_SOON_KEY, process.env.COMING_SOON_LAUNCH_AT);
  if (gated) return gated;

  // FR-SEO-7: uppercase, trailing slashes, duplicate slashes and tracking parameters 301 to the
  // canonical URL before anything else runs. (next.config.ts sets skipTrailingSlashRedirect so
  // Next's own 308 doesn't pre-empt this 301.)
  const canonical = canonicalRedirectTarget(pathname, search);
  if (canonical) {
    return NextResponse.redirect(new URL(canonical, request.url), 301);
  }

  // FR-SEO-7: trailing slashes on every other route (e.g. /privacy/) also 301, without the case
  // and tracking-parameter rules that only apply to the canonical-form routes above.
  const stripped = trailingSlashRedirectTarget(pathname, search);
  if (stripped) {
    return NextResponse.redirect(new URL(stripped, request.url), 301);
  }

  // FR-SEO-7: a page whose handle changed 301s from the old URL to the new one.
  const moved = await lookupSlugRedirect(pathname);
  if (moved) {
    return NextResponse.redirect(new URL(moved, request.url), 301);
  }

  if (pathname.startsWith("/e/")) {
    let slug: string | undefined;
    try {
      slug = decodeURIComponent(pathname.slice(3).split("/")[0]);
    } catch {
      // Fallback to raw slug if decoding fails
      slug = pathname.slice(3).split("/")[0];
    }

    if (slug && !pathname.slice(3).includes("/")) {
      const env = publicEnv();
      const url = `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/event_route_status?p_slug=${encodeURIComponent(slug)}`;

      const res = await fetch(url, {
        headers: {
          apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
          Authorization: `Bearer ${env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}`,
        },
        // @ts-expect-error - cf is a Cloudflare Worker specific property not in standard RequestInit
        cf: { cacheTtl: 300 },
      });

      if (res.ok) {
        const data = await res.json();
        if (data === "gone") {
          // FR-SEO-10: Return HTTP 410 directly from /e/[slug] without a redirect.
          return new NextResponse(
            `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${messages.eventDetail.goneTitle}</title></head><body><h1>410 — ${messages.eventDetail.goneTitle}</h1><p>${messages.eventDetail.goneBody}</p></body></html>`,
            {
              status: 410,
              headers: {
                "Content-Type": "text/html; charset=utf-8",
                "Cache-Control": "public, max-age=300",
                // A response built in middleware skips next.config.ts headers(): add them here (SEC-9).
                ...goneSecurityHeaders(),
              },
            },
          );
        }
      }
    }
    return NextResponse.next();
  }

  // #151: a bare /search is the same for every visitor, so serve it from the ISR route instead of
  // rendering it per request (Workers Free allows 10 ms CPU). Queries stay dynamic on /search.
  if (pathname === "/search" && !search) {
    return NextResponse.rewrite(new URL("/search/browse", request.url));
  }

  // Every other route only needed the redirect checks above. Public pages are ISR and keep the
  // static CSP from next.config.ts, like /e/*; only session routes get the nonce CSP below.
  if (!isSessionPath(pathname)) return NextResponse.next();

  // SEC-9: session routes get a per-request nonce CSP. /e/* above is ISR and keeps the static one.
  const nonce = btoa(crypto.randomUUID());
  return updateSession(request, nonce);
}

const SESSION_PREFIXES = ["/me", "/submit", "/admin", "/auth"];

function isSessionPath(pathname: string): boolean {
  return SESSION_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function goneSecurityHeaders(): Record<string, string> {
  const list = [
    ...baseSecurityHeaders(),
    ...robotsHeaders(publicEnv().NEXT_PUBLIC_SITE_URL),
    { key: "Content-Security-Policy-Report-Only", value: buildStaticCsp() },
  ];
  return Object.fromEntries(list.map((h) => [h.key, h.value]));
}

export const config = {
  // Every route except build assets. FR-SEO-7 needs its 301s on any path: uppercase /E/Slug, and a
  // trailing slash anywhere (next.config.ts turns off Next's own 308). A narrower "/:path+/" entry
  // does not work: Next strips the trailing slash before matching. FR-SEO-10 needs /e/* for 410s
  // and session routes need the nonce CSP; every other route just gets NextResponse.next().
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
