"use client";

import { useEffect, useState } from "react";
import { messages } from "@/lib/messages/en";
import { timeUntilEvent } from "./countdown";

export function EventCountdown({ startsAt }: { startsAt: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const initial = window.setTimeout(update, 0);
    const interval = window.setInterval(update, 1000);
    return () => { window.clearTimeout(initial); window.clearInterval(interval); };
  }, [startsAt]);

  const time = now === null ? null : timeUntilEvent(startsAt, now);
  const labels = messages.eventDetail;
  if (now !== null && !time) return null;
  return (
    <section className="event-sidebar-panel event-countdown" aria-labelledby="event-countdown-heading">
      <h2 id="event-countdown-heading">{labels.countdownHeading}</h2>
      {time?.started ? <p className="event-countdown-started">{labels.countdownStarted}</p> : <div className="event-countdown-grid" role="timer" aria-live="off">
        {(Object.keys(labels.countdownUnits) as (keyof typeof labels.countdownUnits)[]).map((unit) => {
          const value = time ? String(time[unit]).padStart(2, "0") : "—";
          return <div className="event-countdown-unit" key={unit}><span className="event-countdown-value" key={value}>{value}</span><span className="event-countdown-label">{labels.countdownUnits[unit]}</span></div>;
        })}
      </div>}
    </section>
  );
}
