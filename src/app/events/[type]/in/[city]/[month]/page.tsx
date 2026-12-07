import type { Metadata } from "next";
import { SLUG_RE, LandingView, isValidMonth, landingMetadata, loadLandingPage } from "@/modules/events";

// Daily, not hourly: each refresh is a KV write (1,000/day shared by dev and prod) and there are many
// landing URLs. Publish, edit, cancel and unpublish refresh them on demand (revalidatePublishedEvent).
export const revalidate = 86400;
export function generateStaticParams() {
  return [];
}

const filterFor = (type: string, city: string, month: string) =>
  SLUG_RE.test(type) && SLUG_RE.test(city) && isValidMonth(month) ? { type, city, month } : null;

export async function generateMetadata({ params }: PageProps<"/events/[type]/in/[city]/[month]">): Promise<Metadata> {
  const { type, city, month } = await params;
  return landingMetadata(filterFor(type, city, month));
}

export default async function TypeCityMonthPage({ params }: PageProps<"/events/[type]/in/[city]/[month]">) {
  const { type, city, month } = await params;
  return <LandingView data={await loadLandingPage(filterFor(type, city, month))} />;
}
