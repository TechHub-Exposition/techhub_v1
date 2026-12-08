import Link from "next/link";
import { messages } from "@/lib/messages/en";
import { LoginRequiredLink } from "@/modules/identity";
import { feedHref } from "./feed-params";
import { formatEventDate } from "./format";
import { eventPath } from "./paths";
import { listWeekendEvents } from "./queries";

const labels = messages.home;

export async function WeekendRail() {
  const events = await listWeekendEvents();
  return (
    <aside className="weekend-rail" aria-labelledby="weekend-heading">
      <section className="weekend-panel">
        <h3 id="weekend-heading">{labels.thisWeekend}</h3>
        {events?.length ? (
          <ul className="discovery-event-list">
            {events.map((event) => (
              <li key={event.slug}>
                <Link href={eventPath(event.slug)} prefetch={false}>{event.title}</Link>
                <time dateTime={event.starts_at}>{formatEventDate(event.starts_at)}</time>
              </li>
            ))}
          </ul>
        ) : <p>{events ? labels.weekendEmpty : labels.weekendUnavailable}</p>}
        <Link className="weekend-link" href={feedHref({ date: "this-weekend" })} prefetch={false}>
          {labels.viewWeekend}
        </Link>
      </section>
      <section className="weekend-panel">
        <h3>{labels.submitYourEvent}</h3>
        <p>{labels.submitPrompt}</p>
        <LoginRequiredLink href="/submit" className="feed-load-more">{messages.nav.submit}</LoginRequiredLink>
      </section>
    </aside>
  );
}
