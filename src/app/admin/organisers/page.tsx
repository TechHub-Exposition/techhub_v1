import type { Metadata } from "next";
import { messages } from "@/lib/messages/en";
import { listOpenOrganiserRequests, listOrganisers, OrganisersAdmin } from "@/modules/identity";

export const metadata: Metadata = {
  title: `${messages.admin.navTitle} · ${messages.admin.organisersTab}`,
  robots: { index: false },
};

// FR-ORG-4, -5: approve or decline organiser requests and revoke organisers. The RPCs check the
// caller is an admin; the layout's gate is UX only.
export default async function AdminOrganisersPage() {
  const [requests, organisers] = await Promise.all([listOpenOrganiserRequests(), listOrganisers()]);
  return <OrganisersAdmin requests={requests} organisers={organisers} />;
}
