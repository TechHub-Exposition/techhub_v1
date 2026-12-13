"use server";
import { messages } from "@/lib/messages/en";
import { createUserClient } from "@/lib/supabase/server";
import {
  mapOrganiserError,
  organiserRequestSchema,
  resolveOrganiserRequestSchema,
  revokeOrganiserSchema,
  type OrganiserRequestInput,
  type ResolveOrganiserRequestInput,
  type RevokeOrganiserInput,
} from "./organiser-schema";

export type OrganiserActionResult = { ok: true } | { ok: false; error: string; field?: string };

async function authedClient() {
  const supabase = await createUserClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  return supabase;
}

/** FR-ORG-1: request an organiser account. The RPC forces the requester to the caller. */
export async function requestOrganiserAction(input: OrganiserRequestInput): Promise<OrganiserActionResult> {
  const parsed = organiserRequestSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path[0];
    return { ok: false, error: issue?.message ?? messages.errors.invalidInput, ...(typeof path === "string" ? { field: path } : {}) };
  }
  const supabase = await authedClient();
  if (!supabase) return { ok: false, error: messages.errors.authRequired };
  const { error } = await supabase.rpc("request_organiser", {
    p_org_name: parsed.data.orgName,
    p_org_role: parsed.data.orgRole,
    p_link: parsed.data.link ?? undefined,
  });
  if (error) {
    console.error("organiser request failed", error.message);
    return { ok: false, error: mapOrganiserError(error.message) };
  }
  return { ok: true };
}

/** FR-ORG-4: an admin approves or declines a request. The RPC checks the caller is an admin. */
export async function resolveOrganiserRequestAction(
  input: ResolveOrganiserRequestInput,
): Promise<OrganiserActionResult> {
  const parsed = resolveOrganiserRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };
  const supabase = await authedClient();
  if (!supabase) return { ok: false, error: messages.errors.authRequired };
  const { error } = await supabase.rpc("resolve_organiser_request", {
    p_request_id: parsed.data.requestId,
    p_action: parsed.data.action,
    p_reason: parsed.data.reason ?? undefined,
  });
  if (error) return { ok: false, error: mapOrganiserError(error.message) };
  return { ok: true };
}

/** FR-ORG-5: an admin revokes organiser status. Existing pages and memberships are kept. */
export async function revokeOrganiserAction(input: RevokeOrganiserInput): Promise<OrganiserActionResult> {
  const parsed = revokeOrganiserSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.reasonRequired };
  const supabase = await authedClient();
  if (!supabase) return { ok: false, error: messages.errors.authRequired };
  const { error } = await supabase.rpc("revoke_organiser", {
    p_user_id: parsed.data.userId,
    p_reason: parsed.data.reason,
  });
  if (error) return { ok: false, error: mapOrganiserError(error.message) };
  return { ok: true };
}
