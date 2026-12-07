"use server";
import { createPublicClient } from "@/lib/supabase/public";
import { createUserClient } from "@/lib/supabase/server";
import { messages } from "@/lib/messages/en";
import {
  addInstitutionSchema,
  fieldErrorsOf,
  institutionRequestSchema,
  mapInstitutionError,
  mergeInstitutionSchema,
  resolveInstitutionRequestSchema,
  updateInstitutionSchema,
  type FieldErrors,
  type MergeInstitutionInput,
  type ResolveInstitutionRequestInput,
} from "./schema";

export type Institution = {
  id: string;
  slug: string;
  name: string;
  shortName: string | null;
  kind: string;
  city: string | null;
  website: string | null;
};

export type InstitutionRequest = {
  id: string;
  name: string;
  status: "open" | "accepted" | "declined";
  createdAt: string;
  requesterHandle: string | null;
  requesterDisplayName: string | null;
};

export type ActionResult<T = void> =
  | (T extends void ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string };

export type InstitutionFormState = { status: "idle" | "saved" | "error"; errors: FieldErrors };

function rowToInstitution(row: {
  id: string;
  slug: string;
  name: string;
  short_name: string | null;
  kind: string;
  city: string | null;
  website: string | null;
}): Institution {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    shortName: row.short_name,
    kind: row.kind,
    city: row.city,
    website: row.website,
  };
}

/**
 * FR-INST-1: the curated, public institutions list. Anonymous, cookie-less client: this is the
 * same data for every caller, safe for a cached public page as well as the admin picker.
 */
export async function listInstitutions(): Promise<Institution[]> {
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("institutions")
    .select("id, slug, name, short_name, kind, city, website")
    .order("name");
  if (error) throw new Error(`institutions read failed: ${error.code ?? error.message}`);
  return (data ?? []).map(rowToInstitution);
}

/** FR-ADM-10: admin review queue. RLS returns every request only to an admin, the caller's own otherwise. */
export async function listInstitutionRequests(
  status: "open" | "accepted" | "declined" = "open",
): Promise<ActionResult<{ items: InstitutionRequest[] }>> {
  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { data, error } = await supabase
    .from("institution_requests")
    // institution_requests has two FKs to profiles (user_id, resolved_by); name the one we want.
    .select("id, name, status, created_at, profiles:profiles!institution_requests_user_id_fkey(handle, display_name)")
    .eq("status", status)
    .order("created_at");
  if (error) return { ok: false, error: mapInstitutionError(error).message };

  const items: InstitutionRequest[] = (data ?? []).map((r) => {
    const requester = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
    return {
      id: r.id,
      name: r.name,
      status: r.status,
      createdAt: r.created_at,
      requesterHandle: requester?.handle ?? null,
      requesterDisplayName: requester?.display_name ?? null,
    };
  });
  return { ok: true, items };
}

/** A signed-in user who can't find their institution asks for it to be added (FR-INST-3 rate-limits this). */
export async function requestInstitutionAction(
  _prev: InstitutionFormState,
  form: FormData,
): Promise<InstitutionFormState> {
  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { status: "error", errors: { form: messages.errors.authRequired } };
  }

  const parsed = institutionRequestSchema.safeParse({ name: String(form.get("name") ?? "") });
  if (!parsed.success) return { status: "error", errors: fieldErrorsOf(parsed.error) };

  const { error } = await supabase.from("institution_requests").insert({ name: parsed.data.name });
  if (error) return { status: "error", errors: { form: mapInstitutionError(error).message } };
  return { status: "saved", errors: {} };
}

/** FR-ADM-10: admins add an institution directly; RLS (institutions_admin_insert) enforces admin-only. */
export async function addInstitutionAction(
  _prev: InstitutionFormState,
  form: FormData,
): Promise<InstitutionFormState> {
  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { status: "error", errors: { form: messages.errors.authRequired } };
  }

  const parsed = addInstitutionSchema.safeParse({
    slug: String(form.get("slug") ?? ""),
    name: String(form.get("name") ?? ""),
    shortName: String(form.get("shortName") ?? ""),
    kind: String(form.get("kind") ?? ""),
    city: String(form.get("city") ?? ""),
    website: String(form.get("website") ?? ""),
  });
  if (!parsed.success) return { status: "error", errors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;

  const { error } = await supabase.from("institutions").insert({
    slug: v.slug,
    name: v.name,
    short_name: v.shortName,
    kind: v.kind,
    city: v.city,
    website: v.website,
  });
  if (error) {
    const mapped = mapInstitutionError(error);
    return { status: "error", errors: { [mapped.field ?? "form"]: mapped.message } };
  }
  return { status: "saved", errors: {} };
}

/** FR-ADM-10: admins edit an institution; RLS (institutions_admin_update) enforces admin-only. */
export async function updateInstitutionAction(
  _prev: InstitutionFormState,
  form: FormData,
): Promise<InstitutionFormState> {
  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { status: "error", errors: { form: messages.errors.authRequired } };
  }

  const parsed = updateInstitutionSchema.safeParse({
    id: String(form.get("id") ?? ""),
    slug: String(form.get("slug") ?? ""),
    name: String(form.get("name") ?? ""),
    shortName: String(form.get("shortName") ?? ""),
    kind: String(form.get("kind") ?? ""),
    city: String(form.get("city") ?? ""),
    website: String(form.get("website") ?? ""),
  });
  if (!parsed.success) return { status: "error", errors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;

  const { error } = await supabase
    .from("institutions")
    .update({ slug: v.slug, name: v.name, short_name: v.shortName, kind: v.kind, city: v.city, website: v.website })
    .eq("id", v.id);
  if (error) {
    const mapped = mapInstitutionError(error);
    return { status: "error", errors: { [mapped.field ?? "form"]: mapped.message } };
  }
  return { status: "saved", errors: {} };
}

/** FR-ADM-10: admins merge two institutions via `public.merge_institution`. */
export async function mergeInstitutionAction(input: MergeInstitutionInput): Promise<ActionResult> {
  const parsed = mergeInstitutionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { error } = await supabase.rpc("merge_institution", {
    p_from: parsed.data.fromId,
    p_to: parsed.data.toId,
  });
  if (error) return { ok: false, error: mapInstitutionError(error).message };
  return { ok: true };
}

/** FR-ADM-10: admins accept (optionally creating the institution) or decline a request. */
export async function resolveInstitutionRequestAction(
  input: ResolveInstitutionRequestInput,
): Promise<ActionResult<{ institutionId: string | null }>> {
  const parsed = resolveInstitutionRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { data, error } = await supabase.rpc("resolve_institution_request", {
    p_request_id: parsed.data.requestId,
    p_action: parsed.data.action,
    p_institution_id: parsed.data.institutionId ?? null,
  });
  if (error) return { ok: false, error: mapInstitutionError(error).message };
  return { ok: true, institutionId: (data as string | null) ?? null };
}

export type InstitutionFeedEvent = {
  slug: string;
  title: string;
  startsAt: string;
  city: string | null;
};

/**
 * FR-INST-5: the signed-in user's own "From your institution" feed. Logged out (or no institution
 * set) returns an empty feed rather than an auth error, so client components can call it
 * unconditionally - see getMyReactionAction in the engagement module for the same convention.
 */
export async function institutionFeedAction(): Promise<ActionResult<{ events: InstitutionFeedEvent[]; unseenCount: number }>> {
  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: true, events: [], unseenCount: 0 };
  }

  const { data, error } = await supabase.rpc("institution_feed");
  if (error) return { ok: false, error: mapInstitutionError(error).message };
  const payload = data as {
    events: Array<{ slug: string; title: string; starts_at: string; city: string | null }>;
    unseen_count: number;
  };
  return {
    ok: true,
    events: payload.events.map((e) => ({ slug: e.slug, title: e.title, startsAt: e.starts_at, city: e.city })),
    unseenCount: payload.unseen_count,
  };
}

/** FR-INST-5: clears the unseen count once the feed section has been viewed. */
export async function markInstitutionSeenAction(): Promise<ActionResult> {
  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) return { ok: true };

  const { error } = await supabase.rpc("mark_institution_seen");
  if (error) return { ok: false, error: mapInstitutionError(error).message };
  return { ok: true };
}
