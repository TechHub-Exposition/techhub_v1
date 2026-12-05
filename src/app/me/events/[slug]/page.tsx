import { notFound } from "next/navigation";
import { EventDetailView, getRestrictedEventBySlug } from "@/modules/events";

type PageProps = {
  params: Promise<{ slug: string }>;
};

/**
 * FR-EVT-4: Dynamic authenticated route for submitters and admins to view
 * pending or rejected events with their status banner, keeping /e/[slug] cookie-less.
 */
export default async function RestrictedEventPreviewPage({ params }: PageProps) {
  const { slug } = await params;
  const event = await getRestrictedEventBySlug(slug);

  if (!event) {
    notFound();
  }

  return <EventDetailView event={event} />;
}
