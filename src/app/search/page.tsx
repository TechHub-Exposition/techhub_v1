import type { Metadata } from "next";
import { messages } from "@/lib/messages/en";
import { parseEventSearch } from "@/modules/events";
import { HomeContent } from "../home-content";

export const metadata: Metadata = { title: messages.search.heading, robots: { index: false, follow: true } };

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const parsed = parseEventSearch(await searchParams);
  return <HomeContent feed={parsed.success ? { search: parsed.data } : { invalidSearch: true }} />;
}
