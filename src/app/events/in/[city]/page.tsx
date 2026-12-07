import type { Metadata } from "next";
import { SLUG_RE, LandingView, landingMetadata, loadLandingPage } from "@/modules/events";

// Daily, not hourly: each refresh is a KV write (1,000/day shared by dev and prod) and there are many
// landing URLs. Publish, edit, cancel and unpublish refresh them on demand (revalidatePublishedEvent).
export const revalidate = 86400;
export function generateStaticParams() {
  return [];
}

const filterFor = (city: string) => (SLUG_RE.test(city) ? { city } : null);

export async function generateMetadata({ params }: PageProps<"/events/in/[city]">): Promise<Metadata> {
  return landingMetadata(filterFor((await params).city));
}

export default async function CityEventsPage({ params }: PageProps<"/events/in/[city]">) {
  return <LandingView data={await loadLandingPage(filterFor((await params).city))} />;
}
