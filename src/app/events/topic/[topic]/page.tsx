import type { Metadata } from "next";
import { SLUG_RE, LandingView, landingMetadata, loadLandingPage } from "@/modules/events";

export const revalidate = 3600;
export function generateStaticParams() {
  return [];
}

const filterFor = (topic: string) => (SLUG_RE.test(topic) ? { topic } : null);

export async function generateMetadata({ params }: PageProps<"/events/topic/[topic]">): Promise<Metadata> {
  return landingMetadata(filterFor((await params).topic));
}

export default async function TopicEventsPage({ params }: PageProps<"/events/topic/[topic]">) {
  return <LandingView data={await loadLandingPage(filterFor((await params).topic))} />;
}
