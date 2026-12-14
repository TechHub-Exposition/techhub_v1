import { z } from "zod";

/**
 * POST /api/revalidate (FR-SEED-2): lets the "Seed import" workflow refresh the public caches
 * after it writes events straight to the database, which skips the app's own revalidation.
 * Pure parsing and auth only, so it is unit-testable.
 */

/** Same rule as the events.slug CHECK. */
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const HANDLE_RE = /^[a-z0-9_]{3,30}$/;

export const revalidateRequestSchema = z.object({
  slugs: z.array(z.string().max(140).regex(SLUG_RE)).max(500).default([]),
  pageHandles: z.array(z.string().regex(HANDLE_RE)).max(500).default([]),
});

export type RevalidateRequest = z.infer<typeof revalidateRequestSchema>;

/** At least 32 characters, so a weak secret can't be brute-forced over HTTP. */
export const MIN_REVALIDATE_SECRET_LENGTH = 32;

/**
 * Constant-time check of `Authorization: Bearer <secret>`. False when the secret is unset or too
 * short, so an unconfigured Worker never accepts a request.
 */
export function isAuthorizedRevalidate(authorization: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < MIN_REVALIDATE_SECRET_LENGTH || !authorization) return false;
  const prefix = "Bearer ";
  if (!authorization.startsWith(prefix)) return false;
  const given = new TextEncoder().encode(authorization.slice(prefix.length));
  const expected = new TextEncoder().encode(secret);
  let diff = given.length ^ expected.length;
  for (let i = 0; i < expected.length; i += 1) diff |= expected[i]! ^ (given[i] ?? 0);
  return diff === 0;
}
