import { QueueError } from "../queue-error";
import type { Metadata } from "next";
import { messages } from "@/lib/messages/en";
import { listPublishedWithoutReview, UnreviewedQueue } from "@/modules/moderation";

export const metadata: Metadata = {
  title: `${messages.admin.navTitle} · ${messages.admin.unreviewedTab}`,
  robots: { index: false },
};

// FR-ADM-11: events auto-published or edited without review in the last 14 days.
export default async function AdminUnreviewedPage() {
  const result = await listPublishedWithoutReview();

  return (
    <div className="flex flex-col gap-4">
      {result.ok ? (
        <UnreviewedQueue items={result.items} />
      ) : (
        <QueueError error={result.error} href="/admin/unreviewed" />
      )}
    </div>
  );
}
