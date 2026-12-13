/**
 * Validation for organiser requests (FR-ORG-1, -2). Pure: shared by the Server Actions and tests.
 * Every rule mirrors a CHECK on public.organiser_requests; the database is the boundary.
 */
import { z } from "zod";
import { messages } from "@/lib/messages/en";

const e = messages.organiser.errors;

/** Postgres char_length counts code points; String.length counts UTF-16 units. */
const codePoints = (s: string) => Array.from(s).length;

/** Mirrors private.is_https_url(link, 300). */
const LINK_RE = /^https:\/\/[^\s<>"'\\]+$/;

export const organiserRequestSchema = z.object({
  orgName: z
    .string()
    .transform((s) => s.trim())
    .refine((s) => codePoints(s) >= 2 && codePoints(s) <= 120, e.orgNameLength),
  orgRole: z
    .string()
    .transform((s) => s.trim())
    .refine((s) => codePoints(s) >= 2 && codePoints(s) <= 80, e.orgRoleLength),
  link: z
    .string()
    .transform((s) => s.trim())
    .refine((s) => s === "" || (s.length <= 300 && LINK_RE.test(s)), e.link)
    .transform((s) => (s === "" ? null : s)),
});
export type OrganiserRequestInput = z.input<typeof organiserRequestSchema>;

export const resolveOrganiserRequestSchema = z.object({
  requestId: z.string().uuid(),
  action: z.enum(["approve", "decline"]),
  reason: z.string().max(1000).optional(),
});
export type ResolveOrganiserRequestInput = z.input<typeof resolveOrganiserRequestSchema>;

export const revokeOrganiserSchema = z.object({
  userId: z.string().uuid(),
  reason: z.string().min(3).max(1000),
});
export type RevokeOrganiserInput = z.input<typeof revokeOrganiserSchema>;

/** Maps a Postgres error message from the organiser RPCs to a user-facing string. */
export function mapOrganiserError(raw: string | undefined): string {
  const msg = raw ?? "";
  if (msg.includes("request_open")) return e.requestOpen;
  if (msg.includes("already_organiser")) return e.alreadyOrganiser;
  if (msg.includes("rate_limited")) return e.rateLimited;
  if (msg.includes("reason_required")) return messages.errors.reasonRequired;
  if (msg.includes("not_found")) return messages.errors.notFound;
  if (msg.includes("forbidden")) return messages.errors.forbidden;
  return messages.errors.generic;
}
