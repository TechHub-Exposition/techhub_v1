import type { Metadata } from "next";
import { filterForSegment, LandingView, landingMetadata, loadLandingPage } from "@/modules/events";

// `/events/hackathons` (a type) or `/events/2026-12` (a month): one dynamic segment, two meanings.
// Daily, not hourly: each refresh is a KV write (1,000/day shared by dev and prod) and there are many
// landing URLs. Publish, edit, cancel and unpublish refresh them on demand (revalidatePublishedEvent).
export const revalidate = 86400;
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps<"/events/[type]">): Promise<Metadata> {
  return landingMetadata(filterForSegment((await params).type));
}

export default async function TypeOrMonthPage({ params }: PageProps<"/events/[type]">) {
  return <LandingView data={await loadLandingPage(filterForSegment((await params).type))} />;
}
