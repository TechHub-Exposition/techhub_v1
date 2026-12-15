import Link from "next/link";
import { Suspense } from "react";
import { QueueError } from "./queue-error";
import type { Metadata } from "next";
import { messages } from "@/lib/messages/en";
import { AdminTransferForm, EditEventBySlug, EventQueue, getQueueCounts, listPendingEvents } from "@/modules/moderation";

export const metadata: Metadata = { title: messages.admin.navTitle, robots: { index: false } };

const m = messages.admin;

async function Workload({ events }: { events: number | null }) {
  const counts = await getQueueCounts();
  const queues = [
    [m.pendingEvents, "#pending-events", events],
    [m.pendingPages, "/admin/pages", counts.pages],
    [m.openRequests, "/admin/organisers", counts.organisers],
    [m.openReports, "/admin/reports", counts.reports],
  ] as const;
  return (
    <section aria-label={m.workload} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {queues.map(([label, href, count]) => (
        <Link key={href} href={href} prefetch={false} className="rounded-xl border border-line bg-surface p-4 hover:border-gold-400">
          <span className="block text-sm text-fg-muted">{label}</span>
          <strong className={count === null ? "text-sm text-warning" : "text-2xl tabular-nums text-fg"}>
            {count ?? m.countUnavailable}
          </strong>
        </Link>
      ))}
    </section>
  );
}

// FR-ADM-2, -3, -6, -7: the pending-events approval queue. FR-ADM-4 (#108): jump to any event's
// edit form, approved ones included - the queue below only ever lists pending events.
export default async function AdminEventsPage() {
  const result = await listPendingEvents();

  return (
    <div className="flex flex-col gap-4">
      {result.ok && (
        <Suspense fallback={<div className="h-24 animate-pulse rounded-xl bg-surface" />}>
          <Workload events={result.total} />
        </Suspense>
      )}
      <EditEventBySlug />
      <AdminTransferForm />
      {result.ok ? (
        <section id="pending-events" className="scroll-mt-24">
          <h2 className="mb-3 text-lg font-semibold text-fg">{m.pendingEvents}</h2>
          <EventQueue items={result.items} />
        </section>
      ) : (
        <QueueError error={result.error} href="/admin" />
      )}
    </div>
  );
}
