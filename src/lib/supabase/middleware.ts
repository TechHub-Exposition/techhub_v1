import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env";
import { buildDynamicCsp } from "@/lib/security-headers";

/**
 * Refreshes the Supabase session cookie. UX only: authorization lives in RLS and every Server
 * Action re-checks the user (threat model 2.2). Runs only on dynamic routes (see the matcher in
 * src/middleware.ts) so cached public pages pay no middleware CPU.
 */
export async function updateSession(request: NextRequest, nonce?: string) {
  const csp = nonce ? buildDynamicCsp(nonce) : null;
  const createNextResponse = () => {
    if (!nonce || !csp) return NextResponse.next({ request });
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-nonce", nonce);
    requestHeaders.set("Content-Security-Policy-Report-Only", csp);
    return NextResponse.next({ request: { headers: requestHeaders } });
  };

  let response = createNextResponse();
  const env = publicEnv();

  const supabase = createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = createNextResponse();
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        for (const [key, value] of Object.entries(headers ?? {})) {
          response.headers.set(key, value);
        }
      },
    },
  });

  // Do not put code between client creation and getClaims(): it triggers the refresh.
  await supabase.auth.getClaims();

  // SEC-14: anything this middleware touches reads the session and must never be cached.
  response.headers.set("Cache-Control", "private, no-store");
  if (csp) response.headers.set("Content-Security-Policy-Report-Only", csp);
  return response;
}
