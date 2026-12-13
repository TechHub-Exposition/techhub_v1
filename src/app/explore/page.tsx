import type { Metadata } from "next";
import { canonicalUrl } from "@/lib/canonical";
import { messages } from "@/lib/messages/en";
import { ExploreSections } from "@/modules/events";
import "../home.css";

// Public and ISR-cacheable like home; publishes revalidate it on demand (revalidation.ts).
export const revalidate = 3600;
export const metadata: Metadata = {
  title: messages.explore.title,
  description: messages.explore.description,
  alternates: { canonical: canonicalUrl("/explore") },
};

export default function ExplorePage() {
  return (
    <div className="wrap py-6 sm:py-8">
      <ExploreSections />
    </div>
  );
}
