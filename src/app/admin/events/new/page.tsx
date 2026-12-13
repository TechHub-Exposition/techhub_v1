import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { EventSubmitForm, getSubmitFormLookups } from "@/modules/events";
import { getCurrentUser } from "@/modules/identity";

export const metadata: Metadata = { title: messages.admin.newEventHeading, robots: { index: false } };

/**
 * FR-ADM-4 (#108): an admin creates an event directly with #26's form. The admin layout above
 * already gates this subtree to admins (notFound otherwise); the insert trigger
 * (private.events_before_insert) auto-approves it and sets submitted_by/approved_by to the
 * admin's own id - nothing here decides that.
 */
export default async function AdminNewEventPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin/events/new");

  const lookups = await getSubmitFormLookups();

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-2xl font-bold text-fg">{messages.admin.newEventHeading}</h2>
      <EventSubmitForm lookups={lookups} userId={user.id} allowJustMe />
    </div>
  );
}
