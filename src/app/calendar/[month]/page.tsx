import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { CalendarMonthView, parseMonthParam } from "@/modules/events";
import "../calendar.css";

// ISR per month, built on first request. Months more than 24 away 404 (KV write budget), and month
// pages stay out of the index: events have their own canonical pages.
export const revalidate = 3600;
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ month: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { month } = await params;
  return { title: `${messages.calendar.title} ${month}`, robots: { index: false, follow: true } };
}

export default async function CalendarMonthPage({ params }: Props) {
  const target = parseMonthParam((await params).month);
  if (!target) notFound();
  return (
    <div className="wrap">
      <CalendarMonthView month={target} />
    </div>
  );
}
