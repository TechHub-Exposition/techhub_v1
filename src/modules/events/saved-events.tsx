import Link from "next/link";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { RemoveReactionButton, type ReactionKind } from "@/modules/engagement";
import { EventCover, coverUrlFor } from "./event-cover";
import { formatEventDate } from "./format";
import { eventPath } from "./paths";

const L = messages.savedEvents;

export type RawSavedRow = {
  kind: ReactionKind;
  event: {
    id: string;
    slug: string;
    title: string;
    type: string;
    starts_at: string;
    mode: "in_person" | "online" | "hybrid";
    venue_name: string | null;
    city: string | null;
    cover_path: string | null;
    cancelled_at: string | null;
    event_type: { name: string } | null;
    event_city: { name: string } | null;
  };
};

export type SavedEvent = {
  id: string;
  slug: string;
  title: string;
  kind: ReactionKind;
  type: string;
  typeName: string;
  startsAt: string;
  place: string;
  coverPath: string | null;
  canceled: boolean;
};

export function savedEvent({ kind, event }: RawSavedRow): SavedEvent {
  const where = [event.venue_name, event.event_city?.name ?? event.city].filter(Boolean).join(", ");
  return {
    id: event.id,
    slug: event.slug,
    title: event.title,
    kind,
    type: event.type,
    typeName: event.event_type?.name ?? event.type,
    startsAt: event.starts_at,
    place: event.mode === "online" || !where ? messages.eventDetail.formats[event.mode] : where,
    coverPath: event.cover_path,
    canceled: Boolean(event.cancelled_at),
  };
}

export function SavedEventList({ events }: { events: SavedEvent[] }) {
  const storageUrl = publicEnv().NEXT_PUBLIC_SUPABASE_URL;
  return (
    <ul className="saved-list">
      {events.map((event) => (
        <li key={event.id} className="saved-row" data-testid="saved-event">
          <Link href={eventPath(event.slug)} prefetch={false} tabIndex={-1} aria-hidden="true" className="saved-cover">
            <EventCover coverUrl={coverUrlFor(storageUrl, event.coverPath)} type={event.type} width={160} height={90} title={event.title} />
          </Link>
          <div className="saved-text">
            <h3><Link href={eventPath(event.slug)} prefetch={false}>{event.title}</Link></h3>
            <p><time dateTime={event.startsAt}>{formatEventDate(event.startsAt)}</time></p>
            <p>{event.place}</p>
          </div>
          <div className="saved-side">
            <span className="saved-kind" data-canceled={event.canceled || undefined}>
              {event.canceled ? L.canceled : messages.reactions[event.kind]}
            </span>
            <RemoveReactionButton eventId={event.id} title={event.title} />
          </div>
        </li>
      ))}
    </ul>
  );
}
