import type { Metadata } from "next";
import { canonicalUrl } from "@/lib/canonical";
import { messages } from "@/lib/messages/en";
import { CalendarMonthView } from "@/modules/events";
import "./calendar.css";

// Public and ISR-cacheable; publishes revalidate it on demand (revalidation.ts).
export const revalidate = 3600;
export const metadata: Metadata = {
  title: messages.calendar.title,
  description: messages.calendar.description,
  alternates: { canonical: canonicalUrl("/calendar") },
};

export default function CalendarPage() {
  return (
    <div className="wrap">
      <CalendarMonthView />
    </div>
  );
}
