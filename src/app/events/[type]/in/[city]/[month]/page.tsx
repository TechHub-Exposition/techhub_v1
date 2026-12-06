import type { Metadata } from "next";
import { SLUG_RE, LandingView, isValidMonth, landingMetadata, loadLandingPage } from "@/modules/events";

export const revalidate = 3600;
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
