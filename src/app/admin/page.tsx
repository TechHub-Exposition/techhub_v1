import type { Metadata } from "next";
import { messages } from "@/lib/messages/en";
import { AdminTransferForm, EditEventBySlug, EventQueue, listPendingEvents } from "@/modules/moderation";

export const metadata: Metadata = { title: messages.admin.navTitle, robots: { index: false } };

// FR-ADM-2, -3, -6, -7: the pending-events approval queue. FR-ADM-4 (#108): jump to any event's
// edit form, approved ones included - the queue below only ever lists pending events.
export default async function AdminEventsPage() {
  const result = await listPendingEvents();
  const items = result.ok ? result.items : [];

  return (
    <div className="flex flex-col gap-4">
      <EditEventBySlug />
      <AdminTransferForm />
      {!result.ok && <p className="text-sm text-danger">{result.error}</p>}
      <EventQueue items={items} />
    </div>
  );
}
