import type { Metadata } from "next";
import { SLUG_RE, LandingView, landingMetadata, loadLandingPage } from "@/modules/events";

export const revalidate = 3600;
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
