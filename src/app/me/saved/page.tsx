import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { listMySavedEvents, SavedEventList } from "@/modules/events";
import { getCurrentUser } from "@/modules/identity";
import { AccountNav } from "../account-nav";
import "./saved.css";

const L = messages.savedEvents;

export const metadata: Metadata = { title: L.title, robots: { index: false } };

// FR-RX-6. Reads the session, so it is dynamic and never cached (SEC-14). RLS on reactions limits
// the list to the caller's own rows (FR-RX-3).
export default async function SavedEventsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/me/saved");
  const { upcoming, past } = await listMySavedEvents(user.id);
  const browse = <Link href="/explore" prefetch={false} className="btn-primary">{L.browse}</Link>;

  return (
    <div className="flex flex-col gap-6">
      <AccountNav />
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold text-fg">{L.title}</h1>
        <p className="text-fg-muted">{L.intro}</p>
      </div>
      {upcoming.length + past.length === 0 ? (
        <div className="flex flex-col items-start gap-4">
          <p className="text-fg">{L.empty} <span className="text-fg-muted">{L.emptyHelp}</span></p>
          {browse}
        </div>
      ) : (
        <>
          <section aria-labelledby="saved-upcoming">
            <h2 id="saved-upcoming">{L.upcoming}</h2>
            {upcoming.length > 0 ? <SavedEventList events={upcoming} /> : (
              <div className="mt-3 flex flex-col items-start gap-4">
                <p className="text-fg-muted">{L.noUpcoming}</p>
                {browse}
              </div>
            )}
          </section>
          {past.length > 0 && (
            <section aria-labelledby="saved-past">
              <h2 id="saved-past">{L.past}</h2>
              <SavedEventList events={past} />
            </section>
          )}
        </>
      )}
    </div>
  );
}
