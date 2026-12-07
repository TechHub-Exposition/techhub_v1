"use server";
import { revalidatePath } from "next/cache";
import { messages } from "@/lib/messages/en";
import { createPublicClient } from "@/lib/supabase/public";
import { createUserClient } from "@/lib/supabase/server";
import type { ActionResult } from "./actions";
import {
  addCitySchema,
  addSubtypeSchema,
  addTopicSchema,
  deleteLandingCopySchema,
  deleteLookupSchema,
  deleteSubtypeSchema,
  updateCitySchema,
  updateSubtypeSchema,
  updateTopicSchema,
  upsertLandingCopySchema,
  type AddCityInput,
  type AddSubtypeInput,
  type AddTopicInput,
  type CityRow,
  type DeleteLandingCopyInput,
  type DeleteLookupInput,
  type DeleteSubtypeInput,
  type EventTypeRow,
  type LandingCopyRow,
  type SubtypeRow,
  type TopicRow,
  type UpdateCityInput,
  type UpdateSubtypeInput,
  type UpdateTopicInput,
  type UpsertLandingCopyInput,
} from "./taxonomy";

function mapTaxonomyError(code: string | undefined, rawMessage: string | undefined): string {
  const msg = rawMessage ?? "";
  if (msg) console.error("taxonomy write failed", code, msg);
  if (code === "42501" || msg.includes("permission denied") || msg.includes("row-level security")) {
    return messages.errors.forbidden;
  }
  if (code === "23505") return messages.institutions.errors.slugTaken;
  return messages.errors.generic;
}

async function requireAuth(): Promise<ActionResult<{ userId: string }>> {
  const supabase = await createUserClient();
  const { data: claims, error } = await supabase.auth.getClaims();
  if (error || !claims?.claims?.sub) return { ok: false, error: messages.errors.authRequired };
  return { ok: true, userId: claims.claims.sub };
}

/** Public, cacheable reads for the taxonomy admin page (RLS allows select to anon too). */
export async function listTaxonomy(): Promise<{
  cities: CityRow[];
  topics: TopicRow[];
  subtypes: SubtypeRow[];
  eventTypes: EventTypeRow[];
  landingCopy: LandingCopyRow[];
}> {
  const supabase = createPublicClient();
  const [cities, topics, subtypes, eventTypes, landingCopy] = await Promise.all([
    supabase.from("cities").select("slug, name, district, sort").order("sort"),
    supabase.from("topics").select("slug, name, sort").order("sort"),
    supabase.from("event_subtypes").select("type, slug, name, sort").order("type").order("sort"),
    supabase.from("event_types").select("slug, name").order("sort"),
    supabase.from("landing_copy").select("facet, key, intro_md, updated_at").order("facet").order("key"),
  ]);
  return {
    cities: (cities.data ?? []) as CityRow[],
    topics: (topics.data ?? []) as TopicRow[],
    subtypes: (subtypes.data ?? []) as SubtypeRow[],
    eventTypes: (eventTypes.data ?? []) as EventTypeRow[],
    landingCopy: ((landingCopy.data ?? []) as { facet: string; key: string; intro_md: string; updated_at: string }[]).map(
      (row) => ({ facet: row.facet as LandingCopyRow["facet"], key: row.key, introMd: row.intro_md, updatedAt: row.updated_at }),
    ),
  };
}

export async function addCityAction(input: AddCityInput): Promise<ActionResult> {
  const parsed = addCitySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };
  const auth = await requireAuth();
  if (!auth.ok) return auth;

  const supabase = await createUserClient();
  const { error } = await supabase.from("cities").insert({
    slug: parsed.data.slug,
    name: parsed.data.name,
    district: parsed.data.district || null,
    sort: parsed.data.sort,
  });
  if (error) return { ok: false, error: mapTaxonomyError(error.code, error.message) };
  revalidatePath("/admin/taxonomy");
  return { ok: true };
}

export async function updateCityAction(input: UpdateCityInput): Promise<ActionResult> {
  const parsed = updateCitySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };
  const auth = await requireAuth();
  if (!auth.ok) return auth;

  const supabase = await createUserClient();
  const { error } = await supabase
    .from("cities")
    .update({ name: parsed.data.name, district: parsed.data.district || null, sort: parsed.data.sort })
    .eq("slug", parsed.data.slug);
  if (error) return { ok: false, error: mapTaxonomyError(error.code, error.message) };
  revalidatePath("/admin/taxonomy");
  return { ok: true };
}

export async function deleteCityAction(input: DeleteLookupInput): Promise<ActionResult> {
  const parsed = deleteLookupSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };
  const auth = await requireAuth();
  if (!auth.ok) return auth;

  const supabase = await createUserClient();
  const { error } = await supabase.from("cities").delete().eq("slug", parsed.data.slug);
  if (error) return { ok: false, error: mapTaxonomyError(error.code, error.message) };
  revalidatePath("/admin/taxonomy");
  return { ok: true };
}

export async function addTopicAction(input: AddTopicInput): Promise<ActionResult> {
  const parsed = addTopicSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };
  const auth = await requireAuth();
  if (!auth.ok) return auth;

  const supabase = await createUserClient();
  const { error } = await supabase.from("topics").insert(parsed.data);
  if (error) return { ok: false, error: mapTaxonomyError(error.code, error.message) };
  revalidatePath("/admin/taxonomy");
  return { ok: true };
}

export async function updateTopicAction(input: UpdateTopicInput): Promise<ActionResult> {
  const parsed = updateTopicSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };
  const auth = await requireAuth();
  if (!auth.ok) return auth;

  const supabase = await createUserClient();
  const { error } = await supabase
    .from("topics")
    .update({ name: parsed.data.name, sort: parsed.data.sort })
    .eq("slug", parsed.data.slug);
  if (error) return { ok: false, error: mapTaxonomyError(error.code, error.message) };
  revalidatePath("/admin/taxonomy");
  return { ok: true };
}

export async function deleteTopicAction(input: DeleteLookupInput): Promise<ActionResult> {
  const parsed = deleteLookupSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };
  const auth = await requireAuth();
  if (!auth.ok) return auth;

  const supabase = await createUserClient();
  const { error } = await supabase.from("topics").delete().eq("slug", parsed.data.slug);
  if (error) return { ok: false, error: mapTaxonomyError(error.code, error.message) };
  revalidatePath("/admin/taxonomy");
  return { ok: true };
}

export async function addSubtypeAction(input: AddSubtypeInput): Promise<ActionResult> {
  const parsed = addSubtypeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };
  const auth = await requireAuth();
  if (!auth.ok) return auth;

  const supabase = await createUserClient();
  const { error } = await supabase.from("event_subtypes").insert(parsed.data);
  if (error) return { ok: false, error: mapTaxonomyError(error.code, error.message) };
  revalidatePath("/admin/taxonomy");
  return { ok: true };
}

export async function updateSubtypeAction(input: UpdateSubtypeInput): Promise<ActionResult> {
  const parsed = updateSubtypeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };
  const auth = await requireAuth();
  if (!auth.ok) return auth;

  const supabase = await createUserClient();
  const { error } = await supabase
    .from("event_subtypes")
    .update({ name: parsed.data.name, sort: parsed.data.sort })
    .eq("type", parsed.data.type)
    .eq("slug", parsed.data.slug);
  if (error) return { ok: false, error: mapTaxonomyError(error.code, error.message) };
  revalidatePath("/admin/taxonomy");
  return { ok: true };
}

export async function deleteSubtypeAction(input: DeleteSubtypeInput): Promise<ActionResult> {
  const parsed = deleteSubtypeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };
  const auth = await requireAuth();
  if (!auth.ok) return auth;

  const supabase = await createUserClient();
  const { error } = await supabase
    .from("event_subtypes")
    .delete()
    .eq("type", parsed.data.type)
    .eq("slug", parsed.data.slug);
  if (error) return { ok: false, error: mapTaxonomyError(error.code, error.message) };
  revalidatePath("/admin/taxonomy");
  return { ok: true };
}

export async function upsertLandingCopyAction(input: UpsertLandingCopyInput): Promise<ActionResult> {
  const parsed = upsertLandingCopySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };
  const auth = await requireAuth();
  if (!auth.ok) return auth;

  // Not .upsert(): PostgREST's ON CONFLICT DO UPDATE sets every sent column, and authenticated
  // may only UPDATE intro_md (column grant), so an upsert fails with 42501 even for a new row.
  const supabase = await createUserClient();
  const { data: updated, error: updateError } = await supabase
    .from("landing_copy")
    .update({ intro_md: parsed.data.introMd })
    .eq("facet", parsed.data.facet)
    .eq("key", parsed.data.key)
    .select("key");
  if (updateError) return { ok: false, error: mapTaxonomyError(updateError.code, updateError.message) };
  if ((updated ?? []).length === 0) {
    const { error } = await supabase
      .from("landing_copy")
      .insert({ facet: parsed.data.facet, key: parsed.data.key, intro_md: parsed.data.introMd });
    if (error) return { ok: false, error: mapTaxonomyError(error.code, error.message) };
  }
  revalidatePath("/admin/taxonomy");
  return { ok: true };
}

export async function deleteLandingCopyAction(input: DeleteLandingCopyInput): Promise<ActionResult> {
  const parsed = deleteLandingCopySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };
  const auth = await requireAuth();
  if (!auth.ok) return auth;

  const supabase = await createUserClient();
  const { error } = await supabase
    .from("landing_copy")
    .delete()
    .eq("facet", parsed.data.facet)
    .eq("key", parsed.data.key);
  if (error) return { ok: false, error: mapTaxonomyError(error.code, error.message) };
  revalidatePath("/admin/taxonomy");
  return { ok: true };
}
