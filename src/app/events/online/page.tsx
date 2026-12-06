import type { Metadata } from "next";
import { LandingView, landingMetadata, loadLandingPage } from "@/modules/events";

// FR-SEO-8: server-rendered, ISR-cached, cookie-less. Refreshed on demand by revalidatePublishedEvent.
export const revalidate = 3600;

const filter = { online: true };

export function generateMetadata(): Promise<Metadata> {
  return landingMetadata(filter);
}

export default async function OnlineEventsPage() {
  return <LandingView data={await loadLandingPage(filter)} />;
}
