import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { feedHref, parseFeedParams, UpcomingFeed } from "@/modules/events";

export const metadata: Metadata = {
  title: messages.home.upcoming,
  robots: { index: false, follow: true },
};

export default async function FeedPage({ searchParams }: PageProps<"/feed">) {
  const feed = parseFeedParams(await searchParams);
  if (!feed) notFound();
  if (feedHref(feed.filters, feed.cursor) === "/") redirect("/");

  return (
    <div className="discovery discovery-filtered wrap">
      <h1 className="sr-only">{messages.brand.name}</h1>
      <UpcomingFeed {...feed} />
    </div>
  );
}
