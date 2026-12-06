import type { Metadata } from "next";
import { SLUG_RE, LandingView, landingMetadata, loadLandingPage } from "@/modules/events";

export const revalidate = 3600;
export function generateStaticParams() {
  return [];
}

const filterFor = (type: string, subtype: string) =>
  SLUG_RE.test(type) && SLUG_RE.test(subtype) ? { type, subtype } : null;

export async function generateMetadata({ params }: PageProps<"/events/[type]/[subtype]">): Promise<Metadata> {
  const { type, subtype } = await params;
  return landingMetadata(filterFor(type, subtype));
}

export default async function SubtypePage({ params }: PageProps<"/events/[type]/[subtype]">) {
  const { type, subtype } = await params;
  return <LandingView data={await loadLandingPage(filterFor(type, subtype))} />;
}
