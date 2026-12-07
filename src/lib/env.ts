import { z } from "zod";

/**
 * Public (browser-visible) configuration. NEXT_PUBLIC_* values are inlined at build time, so a
 * preview build and a production build are different artifacts.
 *
 * Only these two Supabase values may ever be public. The service-role / secret key must never get
 * a NEXT_PUBLIC_ prefix (threat model §0.2, SEC-5).
 */
const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  NEXT_PUBLIC_SITE_URL: z.url(),
  // FR-SUB-4 (#26): the Turnstile widget's site key, paired with TURNSTILE_SECRET on the server.
  // Not secret by design - Cloudflare's own test site key (always passes) is the local/CI default.
  // Optional: publicEnv() backs every Supabase client, so a missing key must not take the whole
  // site down; the submit form shows turnstileMissing instead (docs/setup-accounts.md §7).
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().min(10).optional(),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

let cached: PublicEnv | undefined;

export function publicEnv(): PublicEnv {
  cached ??= publicEnvSchema.parse({
    // Written out literally so Next.js can inline them.
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
  });
  return cached;
}
