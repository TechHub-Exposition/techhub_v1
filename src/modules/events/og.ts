import "server-only";
import { createPublicClient } from "@/lib/supabase/public";
import { SLUG_RE } from "./landing";

/**
 * FR-SEO-3: the few fields an Open Graph image needs. A light query on purpose: the image route runs
 * on the Worker's 10 ms CPU budget and must not load sections, comments or reaction counts.
 * Reads with the public client, so only approved, not-removed events come back (RLS also hides the rest).
 */
export type OgEvent = {
  title: string;
  startsAt: string;
  mode: "in_person" | "online" | "hybrid";
  cityName: string | null;
  typeName: string;
  subtypeName: string | null;
  updatedAt: string;
};

type OgRow = {
  title: string;
  starts_at: string;
  mode: OgEvent["mode"];
  city: string | null;
  updated_at: string;
  event_type: { name: string } | null;
  event_subtype: { name: string } | null;
  event_city: { name: string } | null;
};

export async function getOgEvent(slug: string): Promise<OgEvent | null> {
  if (slug.length > 120 || !SLUG_RE.test(slug)) return null;
  const { data, error } = await createPublicClient()
    .from("events")
    .select(
      "title, starts_at, mode, city, updated_at, event_type:event_types(name), event_subtype:event_subtypes!events_subtype_fk(name), event_city:cities(name)",
    )
    .eq("slug", slug)
    .eq("status", "approved")
    .is("removed_at", null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const row = data as unknown as OgRow;
  return {
    title: row.title,
    startsAt: row.starts_at,
    mode: row.mode,
    cityName: row.event_city?.name ?? row.city,
    typeName: row.event_type?.name ?? "Tech event",
    subtypeName: row.event_subtype?.name ?? null,
    updatedAt: row.updated_at,
  };
}

export type OgLanding = { heading: string; label: string };

/**
 * Templated image per type and subtype (FR-SEO-3). Text comes from the admin-managed lists, never
 * from the query string, so a crafted URL cannot print arbitrary words on a Techhub-branded image.
 * No arguments gives the generic site image.
 */
export async function getOgLanding(type: string | null, subtype: string | null): Promise<OgLanding | null> {
  if (!type) return subtype ? null : { heading: "Every tech event in Sri Lanka", label: "Techhub" };
  if (!SLUG_RE.test(type) || (subtype !== null && !SLUG_RE.test(subtype))) return null;
  const db = createPublicClient();
  const { data: t, error } = await db.from("event_types").select("name").eq("slug", type).maybeSingle();
  if (error) throw new Error(error.message);
  if (!t) return null;
  const typeName = (t as { name: string }).name;
  if (!subtype) return { heading: `${typeName} in Sri Lanka`, label: "Events" };
  const { data: s, error: subError } = await db
    .from("event_subtypes")
    .select("name")
    .eq("type", type)
    .eq("slug", subtype)
    .maybeSingle();
  if (subError) throw new Error(subError.message);
  if (!s) return null;
  return { heading: `${(s as { name: string }).name} in Sri Lanka`, label: typeName };
}
