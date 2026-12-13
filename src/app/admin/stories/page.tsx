import type { Metadata } from "next";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { listPendingSeriesStories, SeriesStoryQueue } from "@/modules/moderation";

export const metadata: Metadata = { title: `${messages.admin.navTitle} · ${messages.admin.storiesTab}`, robots: { index: false } };

// FR-SER-4: pending past-edition stories of event series pages.
export default async function AdminSeriesStoriesPage() {
  const items = await listPendingSeriesStories();
  return (
    <div className="flex flex-col gap-4">
      <p className="text-fg-muted">{messages.admin.storiesIntro}</p>
      <SeriesStoryQueue items={items} storageUrl={publicEnv().NEXT_PUBLIC_SUPABASE_URL} />
    </div>
  );
}
