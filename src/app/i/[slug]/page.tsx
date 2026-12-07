import type { Metadata } from "next";
import { SLUG_RE, LandingView, landingMetadata, loadLandingPage } from "@/modules/events";

// Daily, not hourly: each refresh is a KV write (1,000/day shared by dev and prod) and there are many
// landing URLs. Publish, edit, cancel and unpublish refresh them on demand (revalidatePublishedEvent).
export const revalidate = 86400;
export function generateStaticParams() {
  return [];
}

const filterFor = (slug: string) => (SLUG_RE.test(slug) ? { institution: slug } : null);

export async function generateMetadata({ params }: PageProps<"/i/[slug]">): Promise<Metadata> {
  return landingMetadata(filterFor((await params).slug));
}

export default async function InstitutionPage({ params }: PageProps<"/i/[slug]">) {
  return <LandingView data={await loadLandingPage(filterFor((await params).slug))} />;
}
