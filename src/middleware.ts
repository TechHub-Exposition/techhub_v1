import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

// Edge `middleware` is kept on purpose instead of Next 16's Node `proxy`: OpenNext for
// Cloudflare marks Node middleware as experimental. See docs/decisions/0001-opennext-spike.md.
export async function middleware(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  return updateSession(request, nonce);
}

export const config = {
  // Only session-reading routes. Public, cached routes are excluded so cache hits stay cheap.
  matcher: ["/me/:path*", "/submit/:path*", "/admin/:path*", "/auth/:path*"],
};
