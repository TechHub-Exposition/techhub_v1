"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createUserClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-next";
import { publicEnv } from "@/lib/env";

const providerSchema = z.enum(["google", "linkedin_oidc"]);

/**
 * Starts the OAuth PKCE flow. Server Actions are public endpoints (threat model 2.2): validate
 * every input. Next.js has already checked that Origin matches Host for this action.
 * The redirect URL must also be on the Supabase project's Redirect URL allowlist (ENV-2).
 */
export async function signInWithProvider(formData: FormData) {
  const provider = providerSchema.safeParse(formData.get("provider"));
  if (!provider.success) redirect("/login?error=1");

  const next = safeNextPath(String(formData.get("next") ?? "/"));
  // Configured, not request-derived: Host/Origin headers can be rewritten by proxies.
  const origin = publicEnv().NEXT_PUBLIC_SITE_URL;

  const supabase = await createUserClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: provider.data,
    options: { redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error || !data.url) redirect("/login?error=1");
  redirect(data.url);
}

export async function signOut() {
  const supabase = await createUserClient();
  await supabase.auth.signOut();
  redirect("/");
}
