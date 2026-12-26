import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { parseFeedParams } from "@/modules/events";
import { HomeContent } from "../home-content";

export const metadata: Metadata = {
  title: messages.home.upcoming,
  robots: { index: false, follow: true },
};

export default async function FeedPage({ searchParams }: PageProps<"/feed">) {
  const feed = parseFeedParams(await searchParams);
  if (!feed) notFound();
  // No filters is the full list: home links here for everything past its first posts.
  return <HomeContent feed={feed} />;
}
