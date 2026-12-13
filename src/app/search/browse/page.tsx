import type { Metadata } from "next";
import { messages } from "@/lib/messages/en";
import { parseEventSearch } from "@/modules/events";
import { HomeContent } from "../../home-content";

// #151: `/search` with no query string is rewritten here by src/middleware.ts, so the most common
// search visit (the top-bar search link) is an ISR cache read instead of an SSR render on Workers
// Free. Same content as `/search`; refreshed on publish with `/` (revalidatePublishedEvent).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: messages.search.heading,
  robots: { index: false, follow: true },
  alternates: { canonical: "/search" },
};

export default function SearchBrowsePage() {
  const parsed = parseEventSearch({});
  return <HomeContent feed={parsed.success ? { search: parsed.data } : { invalidSearch: true }} />;
}
