import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { feedHref, parseFeedParams } from "@/modules/events";
import { HomeContent } from "../home-content";

export const metadata: Metadata = {
  title: messages.home.upcoming,
  robots: { index: false, follow: true },
};

export default async function FeedPage({ searchParams }: PageProps<"/feed">) {
  const feed = parseFeedParams(await searchParams);
  if (!feed) notFound();
  if (feedHref(feed.filters, feed.cursor) === "/") redirect("/");

  return <HomeContent feed={feed} />;
}
