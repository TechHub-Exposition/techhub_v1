import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { updateSession } from "@/lib/supabase/middleware";

// Edge `middleware` is kept on purpose instead of Next 16's Node `proxy`: OpenNext for
// Cloudflare marks Node middleware as experimental. See docs/decisions/0001-opennext-spike.md.
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/e/")) {
    const slug = pathname.slice(3).split("/")[0];
    if (slug && !pathname.slice(3).includes("/")) {
      const env = publicEnv();
      const supabase = createClient(
        env.NEXT_PUBLIC_SUPABASE_URL,
        env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
      );
      const { data, error } = await supabase.rpc("event_route_status", { p_slug: slug });
      if (!error && data === "gone") {
        // FR-SEO-10: Return HTTP 410 directly from /e/[slug] without a redirect.
        return new NextResponse(
          `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${messages.eventDetail.goneTitle}</title></head><body><h1>410 — ${messages.eventDetail.goneTitle}</h1><p>${messages.eventDetail.goneBody}</p></body></html>`,
          {
            status: 410,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "public, max-age=300",
            },
          },
        );
      }
    }
    return NextResponse.next();
  }

  return updateSession(request);
}

export const config = {
  // Session-reading routes + /e/:path* for direct HTTP 410 Gone checks (FR-SEO-10).
  matcher: ["/e/:path*", "/me/:path*", "/submit/:path*", "/admin/:path*", "/auth/:path*"],
};
