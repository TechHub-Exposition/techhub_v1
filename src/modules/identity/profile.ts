import "server-only";
import { cache } from "react";
import { z } from "zod";
import { createPublicClient } from "@/lib/supabase/public";
import { isSafeHttpsUrl } from "@/lib/safe-url";
import { normalizeHandle } from "./profile-format";
import { PROFILE_ROLES, type ProfileRole } from "./profile-schema";

/**
 * Shape of get_public_profile(handle) (FR-PRO-1, FR-PRO-5, FR-PRO-6). Postgres decides what is
 * public: `institution` and `going` are present only when the owner switched them on.
 */
const publicProfileSchema = z.object({
  id: z.uuid(),
  handle: z.string(),
  display_name: z.string(),
  avatar_url: z.string().nullable(),
  verified: z.boolean(),
  joined_at: z.string(),
  role: z.enum(PROFILE_ROLES).nullable().catch(null),
  bio: z.string().nullable(),
  organisation: z.string().nullable(),
  links: z
    .object({ linkedin: z.string().optional(), github: z.string().optional(), website: z.string().optional() })
    .catch({}),
  institution: z.object({ slug: z.string(), name: z.string() }).nullish(),
  going: z
    .array(z.object({ slug: z.string(), title: z.string(), starts_at: z.string(), city: z.string().nullable(), mode: z.string() }))
    .nullish(),
  interested: z
    .array(z.object({ slug: z.string(), title: z.string(), starts_at: z.string(), city: z.string().nullable(), mode: z.string() }))
    .nullish(),
  recent_comments: z
    .array(z.object({ id: z.uuid(), body: z.string(), created_at: z.string(), event_slug: z.string(), event_title: z.string() }))
    .catch([]),
});

export type PublicProfile = {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  verified: boolean;
  joinedAt: string;
  role: ProfileRole | null;
  bio: string | null;
  organisation: string | null;
  /** https:// only (DB CHECK, and re-checked here before rendering as a link). */
  links: { kind: "linkedin" | "github" | "website"; url: string }[];
  /** Only when the owner opted in (FR-PRO-5). */
  institution: { slug: string; name: string } | null;
  /** Upcoming Going events, only when the owner opted in; null otherwise. */
  going: { slug: string; title: string; startsAt: string; city: string | null; mode: string }[] | null;
  interested: { slug: string; title: string; startsAt: string; city: string | null; mode: string }[] | null;
  recentComments: { id: string; body: string; createdAt: string; eventSlug: string; eventTitle: string }[];
};

/**
 * Public profile by handle, or null if there is none. Cookie-less client: safe in an ISR page
 * (SEC-14). Reads only through the RPC, never the tables, so private fields stay in Postgres.
 * Wrapped in cache() so generateMetadata and the page share one call per render.
 */
export const getPublicProfile = cache(async (rawHandle: string): Promise<PublicProfile | null> => {
  const handle = normalizeHandle(rawHandle);
  if (!handle) return null;

  const { data, error } = await createPublicClient().rpc("get_public_profile", { p_handle: handle });
  if (error) throw new Error(`get_public_profile failed: ${error.code ?? error.message}`);
  if (data == null) return null;

  const p = publicProfileSchema.parse(data);
  return {
    id: p.id,
    handle: p.handle,
    displayName: p.display_name,
    avatarUrl: p.avatar_url,
    verified: p.verified,
    joinedAt: p.joined_at,
    role: p.role,
    bio: p.bio,
    organisation: p.organisation,
    links: (["linkedin", "github", "website"] as const)
      .map((kind) => ({ kind, url: p.links[kind] }))
      .filter((l): l is PublicProfile["links"][number] => isSafeHttpsUrl(l.url)),
    institution: p.institution ?? null,
    going: p.going
      ? p.going.map((g) => ({ slug: g.slug, title: g.title, startsAt: g.starts_at, city: g.city, mode: g.mode }))
      : null,
    interested: p.interested
      ? p.interested.map((g) => ({ slug: g.slug, title: g.title, startsAt: g.starts_at, city: g.city, mode: g.mode }))
      : null,
    recentComments: p.recent_comments.map((c) => ({
      id: c.id,
      body: c.body,
      createdAt: c.created_at,
      eventSlug: c.event_slug,
      eventTitle: c.event_title,
    })),
  };
});
