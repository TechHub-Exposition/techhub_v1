import { NextResponse, type NextRequest } from "next/server";
import { createUserClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-next";
import { publicEnv } from "@/lib/env";
import { postLoginPath } from "@/modules/identity";

/** OAuth PKCE callback: exchange the code for a session, then return to a safe same-origin path. */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = publicEnv().NEXT_PUBLIC_SITE_URL;
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  if (code) {
    const supabase = await createUserClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // FR-PRO-3: first login goes through onboarding, which then continues to `next`.
      const res = NextResponse.redirect(`${origin}${await postLoginPath(supabase, next)}`);
      res.headers.set("Cache-Control", "private, no-store");
      return res;
    }
    console.error("auth callback: code exchange failed", error.code ?? error.name);
  }
  return NextResponse.redirect(`${origin}/login?error=1`);
}
