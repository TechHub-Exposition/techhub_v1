import type { Metadata } from "next";
import { messages } from "@/lib/messages/en";
import { listTaxonomy, TaxonomyAdmin } from "@/modules/moderation";

export const metadata: Metadata = {
  title: `${messages.admin.navTitle} · ${messages.admin.taxonomyTab}`,
  robots: { index: false },
};

// FR-ADM-13: cities, subtypes, topics and landing-page copy. RLS enforces admin-only writes.
export default async function AdminTaxonomyPage() {
  const { cities, topics, subtypes, eventTypes, landingCopy } = await listTaxonomy();

  return <TaxonomyAdmin cities={cities} topics={topics} subtypes={subtypes} eventTypes={eventTypes} landingCopy={landingCopy} />;
}
