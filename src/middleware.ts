import { NextResponse, type NextRequest } from "next/server";
import { canonicalRedirectTarget, isCanonicalPath } from "@/lib/canonical";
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

  // FR-SEO-7: uppercase, trailing slashes, duplicate slashes and tracking parameters 301 to the
  // canonical URL before anything else runs. (next.config.ts sets skipTrailingSlashRedirect so
  // Next's own 308 doesn't pre-empt this 301.)
  const canonical = canonicalRedirectTarget(pathname, search);
  if (canonical) {
    return NextResponse.redirect(new URL(canonical, request.url), 301);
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

  // Other canonical-form public routes (/p, /events, /i) only needed the redirect check above.
  // They are ISR and keep the static CSP from next.config.ts, like /e/*.
  if (isCanonicalPath(pathname)) return NextResponse.next();

  // SEC-9: session routes get a per-request nonce CSP. /e/* above is ISR and keeps the static one.
  const nonce = btoa(crypto.randomUUID());
  return updateSession(request, nonce);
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
  // Session-reading routes, /e/:path* for direct HTTP 410 Gone checks (FR-SEO-10), and the other
  // public routes that need canonical-URL redirects (FR-SEO-7).
  matcher: [
    // Next's matcher is case-sensitive, and /E/Slug must still reach the redirect (FR-SEO-7), so
    // the canonical-form prefixes are written as character classes. Literal on purpose: Next
    // needs the matcher to be statically analysable.
    "/([eE])/:path*",
    "/([pP])/:path*",
    "/([eE][vV][eE][nN][tT][sS])/:path*",
    "/([iI])/:path*",
    "/me/:path*",
    "/submit/:path*",
    "/admin/:path*",
    "/auth/:path*",
  ],
};
