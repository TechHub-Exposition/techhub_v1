import type { Metadata } from "next";
import { messages } from "@/lib/messages/en";
import { InstitutionsAdmin, listInstitutionRequests, listInstitutions } from "@/modules/institutions";

export const metadata: Metadata = {
  title: `${messages.admin.navTitle} · ${messages.admin.institutionsTab}`,
  robots: { index: false },
};

// FR-ADM-10: open institution requests (accept/decline), and the curated institutions list
// (add/edit/merge). RLS enforces admin-only writes and admin-only read of other users' requests.
export default async function AdminInstitutionsPage() {
  const [institutions, requestsResult] = await Promise.all([listInstitutions(), listInstitutionRequests("open")]);
  const requests = requestsResult.ok ? requestsResult.items : [];

  return (
    <div className="flex flex-col gap-4">
      {!requestsResult.ok && <p className="text-sm text-danger">{requestsResult.error}</p>}
      <InstitutionsAdmin institutions={institutions} requests={requests} />
    </div>
  );
}
