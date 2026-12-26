"use client";
import type { ReactNode } from "react";
import { messages } from "@/lib/messages/en";
import { formatShortDay } from "./format";
import { registrationWindow, type TimelineDate } from "./key-dates";
import { useNow } from "./use-now";

/**
 * FR-TYPE-21 on the event page: the Register button while registration is open, else why it isn't and
 * `otherwise` (a plain link to the organizer's site). The page is cached, so the visitor's clock decides.
 */
export function RegistrationGate({ timeline, renderedAt, children, otherwise = null }: { timeline: TimelineDate[]; renderedAt: number; children: ReactNode; otherwise?: ReactNode }) {
  const registration = registrationWindow(timeline, useNow(renderedAt));
  if (registration.state === "open") return children;
  if (!otherwise) return null;
  return (
    <>
      <span className="registration-state">
        {registration.state === "closed" ? messages.keyDates.registrationClosed : messages.keyDates.registrationOpens(formatShortDay(registration.opensAt))}
      </span>
      {otherwise}
    </>
  );
}
