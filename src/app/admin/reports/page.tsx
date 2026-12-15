import { QueueError } from "../queue-error";
import type { Metadata } from "next";
import { messages } from "@/lib/messages/en";
import { listOpenReports, ReportsQueue } from "@/modules/moderation";

export const metadata: Metadata = {
  title: `${messages.admin.navTitle} · ${messages.admin.reportsTab}`,
  robots: { index: false },
};

// FR-ADM-8 / FR-VER-7: open reports, high priority first.
export default async function AdminReportsPage() {
  const result = await listOpenReports();

  return (
    <div className="flex flex-col gap-4">
      {result.ok ? (
        <ReportsQueue groups={result.groups} />
      ) : (
        <QueueError error={result.error} href="/admin/reports" />
      )}
    </div>
  );
}
