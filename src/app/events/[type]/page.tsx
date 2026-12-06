import type { Metadata } from "next";
import { filterForSegment, LandingView, landingMetadata, loadLandingPage } from "@/modules/events";

// `/events/hackathons` (a type) or `/events/2026-12` (a month): one dynamic segment, two meanings.
export const revalidate = 3600;
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps<"/events/[type]">): Promise<Metadata> {
  return landingMetadata(filterForSegment((await params).type));
}

export default async function TypeOrMonthPage({ params }: PageProps<"/events/[type]">) {
  return <LandingView data={await loadLandingPage(filterForSegment((await params).type))} />;
}
