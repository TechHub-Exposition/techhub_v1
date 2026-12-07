import type { Metadata } from "next";
import { SLUG_RE, LandingView, landingMetadata, loadLandingPage } from "@/modules/events";

// Daily, not hourly: each refresh is a KV write (1,000/day shared by dev and prod) and there are many
// landing URLs. Publish, edit, cancel and unpublish refresh them on demand (revalidatePublishedEvent).
export const revalidate = 86400;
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
