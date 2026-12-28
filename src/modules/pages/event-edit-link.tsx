"use client";
import Link from "next/link";
import { messages } from "@/lib/messages/en";
import { usePageAccess } from "./use-page-access";

/**
 * FR-EVT-10: "Edit event" on /e/[slug], shown only to the host page's owners and page admins and to
 * Techhub admins. The edit route and RLS do the real check.
 */
export function EventEditLink({ slug, hostPageId }: { slug: string; hostPageId: string | null }) {
  const { role, isTechhubAdmin } = usePageAccess(hostPageId);
  if (!role && !isTechhubAdmin) return null;
  return (
    <Link href={`/me/events/${slug}/edit`} prefetch={false} className="btn-secondary" data-testid="event-edit-link">
      {messages.eventDetail.editEvent}
    </Link>
  );
}
