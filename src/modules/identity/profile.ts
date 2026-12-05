import "server-only";
import { cache } from "react";
import { z } from "zod";
import { createPublicClient } from "@/lib/supabase/public";
import { normalizeHandle } from "./profile-format";

/**
 * Shape of get_public_profile(handle) (FR-PRO-1, FR-PRO-6). T1 uses the identity fields only;
 * zod drops the rest. T1.5 (#43, FR-PRO-5) adds role, bio, links, institution and going here.
 */
const publicProfileSchema = z.object({
  id: z.uuid(),
  handle: z.string(),
  display_name: z.string(),
  avatar_url: z.string().nullable(),
  verified: z.boolean(),
  joined_at: z.string(),
});

export type PublicProfile = {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  verified: boolean;
  joinedAt: string;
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
  };
});
