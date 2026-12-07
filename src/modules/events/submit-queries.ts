import "server-only";
import { createPublicClient } from "@/lib/supabase/public";
import { listMyPages, type MyPage } from "@/modules/pages";
import { listInstitutions, type Institution } from "@/modules/institutions";

export type EventTypeOption = {
  slug: string;
  name: string;
  sections: string[];
  sectionLabels: Record<string, string>;
};

export type EventSubtypeOption = { type: string; slug: string; name: string };
export type LookupOption = { slug: string; name: string };

export type SubmitFormLookups = {
  eventTypes: EventTypeOption[];
  eventSubtypes: EventSubtypeOption[];
  topics: LookupOption[];
  cities: LookupOption[];
  institutions: Institution[];
  myPages: MyPage[];
};

/**
 * Everything the /submit form needs: public lookups (cacheable) plus the caller's own pages
 * (FR-PAGE-5, "Just me" or an approved page you own), which needs the session (SEC-14, UX only -
 * host_page_id is re-checked by RLS on insert).
 */
export async function getSubmitFormLookups(): Promise<SubmitFormLookups> {
  const db = createPublicClient();
  const [typesRes, subtypesRes, topicsRes, citiesRes, myPages, institutions] = await Promise.all([
    db.from("event_types").select("slug, name, sections, section_labels").order("sort"),
    db.from("event_subtypes").select("type, slug, name").order("type").order("sort"),
    db.from("topics").select("slug, name").order("sort").order("name"),
    db.from("cities").select("slug, name").order("sort").order("name"),
    listMyPages(),
    listInstitutions(),
  ]);

  const eventTypes: EventTypeOption[] = (typesRes.data ?? []).map((t) => ({
    slug: t.slug,
    name: t.name,
    sections: t.sections,
    sectionLabels: t.section_labels as Record<string, string>,
  }));

  return {
    eventTypes,
    eventSubtypes: subtypesRes.data ?? [],
    topics: topicsRes.data ?? [],
    cities: citiesRes.data ?? [],
    institutions,
    myPages,
  };
}
