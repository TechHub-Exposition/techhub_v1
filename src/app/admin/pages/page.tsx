import { QueueError } from "../queue-error";
import type { Metadata } from "next";
import { messages } from "@/lib/messages/en";
import { listInstitutions } from "@/modules/institutions";
import { AdminPageOwnerForm, listPendingPages, PageQueue } from "@/modules/moderation";

export const metadata: Metadata = { title: `${messages.admin.navTitle} · ${messages.admin.pagesTab}`, robots: { index: false } };

// FR-ADM-5: pages awaiting approval, merge and institution linking. FR-PAGE-12: reassign an owner.
export default async function AdminPagesPage() {
  const [result, institutions] = await Promise.all([listPendingPages(null), listInstitutions()]);

  return (
    <div className="flex flex-col gap-4">
      {result.ok ? (
        <PageQueue items={result.items} institutions={institutions} />
      ) : (
        <QueueError error={result.error} href="/admin/pages" />
      )}
      <AdminPageOwnerForm />
    </div>
  );
}
