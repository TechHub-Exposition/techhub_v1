import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { EventEditForm, canEditEvent, getRestrictedEventBySlug, listEventCities } from "@/modules/events";
import { getCurrentUser } from "@/modules/identity";

export const metadata: Metadata = { title: messages.eventEdit.heading, robots: { index: false } };

type PageProps = {
  params: Promise<{ slug: string }>;
};

/**
 * FR-SUB-8, -9 (#30): the owner's (or an admin's) edit form. Authorization stays in Postgres
 * (events RLS, the re-review trigger, can_edit_event); this route only shows or hides the form.
 */
export default async function EditEventPage({ params }: PageProps) {
  const { slug } = await params;
  const [event, cities, user] = await Promise.all([getRestrictedEventBySlug(slug), listEventCities(), getCurrentUser()]);

  // An approved event is readable by every signed-in user, so "can read it" is not "can edit it".
  if (!user || !event || !(await canEditEvent(event.id))) {
    notFound();
  }

  return (
    <div className="page-column flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-fg">{messages.eventEdit.heading}</h1>
        <Link href="/me/submissions" prefetch={false} className="nav-link !px-0">
          {messages.eventEdit.backToSubmissions}
        </Link>
      </div>
      <EventEditForm event={event} cities={cities} userId={user.id} />
    </div>
  );
}
