import { QueueError } from "../queue-error";
import type { Metadata } from "next";
import { formatEventDateTimeSlt } from "@/lib/format-slt";
import { messages } from "@/lib/messages/en";
import { listAuditLog } from "@/modules/moderation";

export const metadata: Metadata = { title: `${messages.admin.navTitle} · ${messages.admin.auditTab}`, robots: { index: false } };

// FR-ADM-8: the audit log. audit_log's own RLS already restricts reads to admins.
export default async function AdminAuditPage() {
  const result = await listAuditLog(200);
  if (!result.ok) return <QueueError error={result.error} href="/admin/audit" />;
  const { items } = result;

  return (
    <div className="flex flex-col gap-4">
      {items.length === 0 && <p className="text-sm text-fg-muted">{messages.admin.emptyAuditLog}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-line text-fg-muted">
              <th className="py-2 pr-4">{messages.admin.auditWhen}</th>
              <th className="py-2 pr-4">{messages.admin.auditActor}</th>
              <th className="py-2 pr-4">{messages.admin.auditAction}</th>
              <th className="py-2 pr-4">{messages.admin.auditTarget}</th>
              <th className="py-2 pr-4">{messages.admin.auditReason}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((row) => (
              <tr key={row.id} className="border-b border-line/50 align-top">
                <td className="py-2 pr-4 whitespace-nowrap">{formatEventDateTimeSlt(row.at)}</td>
                <td className="py-2 pr-4">{row.actorHandle ?? messages.admin.auditSystemActor}</td>
                <td className="py-2 pr-4">{row.action}</td>
                <td className="py-2 pr-4">
                  {row.targetTable}
                  {row.targetId ? ` #${row.targetId.slice(0, 8)}` : ""}
                </td>
                <td className="py-2 pr-4 text-fg-muted">{row.reason ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
