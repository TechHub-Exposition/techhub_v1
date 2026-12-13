import type { Metadata } from "next";
import { messages } from "@/lib/messages/en";
import { listInstitutions } from "@/modules/institutions";
import { AdminPageOwnerForm, listPendingPages, PageQueue } from "@/modules/moderation";

export const metadata: Metadata = { title: `${messages.admin.navTitle} · ${messages.admin.pagesTab}`, robots: { index: false } };

// FR-ADM-5: pages awaiting approval, merge and institution linking. FR-PAGE-12: reassign an owner.
export default async function AdminPagesPage() {
  const [result, institutions] = await Promise.all([listPendingPages(null), listInstitutions()]);
  const items = result.ok ? result.items : [];

  return (
    <div className="flex flex-col gap-4">
      {!result.ok && <p className="text-sm text-danger">{result.error}</p>}
      <PageQueue items={items} institutions={institutions} />
      <AdminPageOwnerForm />
    </div>
  );
}
