import type { Metadata } from "next";
import { canonicalUrl } from "@/lib/canonical";
import { HomeContent } from "./home-content";

// Keep the public home page ISR-cacheable and independent of request cookies.
export const revalidate = 3600;
export const metadata: Metadata = { alternates: { canonical: canonicalUrl("/") } };

export default function HomePage() {
  return <HomeContent />;
}
