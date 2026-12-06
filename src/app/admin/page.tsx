import type { Metadata } from "next";
import { messages } from "@/lib/messages/en";
import { EventQueue, listPendingEvents } from "@/modules/moderation";

export const metadata: Metadata = { title: messages.admin.navTitle, robots: { index: false } };

// FR-ADM-2, -3, -6, -7: the pending-events approval queue.
export default async function AdminEventsPage() {
  const result = await listPendingEvents();
  const items = result.ok ? result.items : [];

  return (
    <div className="flex flex-col gap-4">
      {!result.ok && <p className="text-sm text-danger">{result.error}</p>}
      <EventQueue items={items} />
    </div>
  );
}
