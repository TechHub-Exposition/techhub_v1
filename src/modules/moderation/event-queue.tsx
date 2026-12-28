"use client";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import Link from "next/link";
import { publicEnv } from "@/lib/env";
import { formatEventDateTimeSlt } from "@/lib/format-slt";
import { messages } from "@/lib/messages/en";
import { getHostname, isSafeHttpsUrl } from "@/lib/safe-url";
import { approveEventAction, getAdminNoteAction, rejectEventAction, setAdminNoteAction } from "./actions";
import { changedFields, Diff } from "./diff";
import type { EventQueueItem } from "./queue";

const m = messages.admin;

// Inlined rather than imported from @/modules/events: that barrel also re-exports server-only
// query code, which breaks the client bundle for this "use client" component.
const eventEditPath = (slug: string) => `/me/events/${slug}/edit`;

// previous_snapshot (to_jsonb(old) - 'search', set only on a re-review) uses the events table's
// own column names; map item's camelCase fields back to them so Diff lines up before and after.
function currentSnapshot(item: EventQueueItem): Record<string, unknown> {
  return {
    type: item.type,
    subtype: item.subtype,
    title: item.title,
    summary: item.summary,
    description_md: item.descriptionMd,
    starts_at: item.startsAt,
    ends_at: item.endsAt,
    mode: item.mode,
    venue_name: item.venueName,
    address: item.address,
    city: item.city,
    online_url: item.onlineUrl,
    registration_mode: item.registrationMode,
    registration_url: item.registrationUrl,
    photo_album_url: item.photoAlbumUrl,
    social_links: item.socialLinks,
    price_lkr: item.priceLkr,
    capacity: item.capacity,
    tags: item.tags,
    details: item.details,
  };
}

function AdminNote({ eventId }: { eventId: string }) {
  const [note, setNote] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function load() {
    if (note !== null) return;
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await getAdminNoteAction({ eventId });
      setPending(false);
      if (result.ok) {
        setNote(result.note ?? "");
        setDraft(result.note ?? "");
      } else {
        setError(result.error);
      }
    });
  }

  function save() {
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await setAdminNoteAction({ eventId, note: draft });
      setPending(false);
      if (!result.ok) setError(result.error);
      else setNote(draft);
    });
  }

  return (
    <details onToggle={(ev) => ev.currentTarget.open && load()}>
      <summary className="cursor-pointer text-sm font-medium text-fg">{m.adminNoteLabel}</summary>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      {note === null ? (
        pending && <p className="mt-2 text-sm text-fg-muted">{m.loadingAdminNote}</p>
      ) : (
        <div className="mt-2 flex flex-col gap-2">
          <textarea
            className="input"
            rows={3}
            maxLength={2000}
            value={draft}
            onChange={(ev) => setDraft(ev.target.value)}
            disabled={pending}
          />
          <button type="button" className="btn-secondary self-start" disabled={pending} onClick={save}>
            {m.saveNote}
          </button>
        </div>
      )}
    </details>
  );
}

function EventCard({ item }: { item: EventQueueItem }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const env = publicEnv();
  const coverUrl = item.coverPath
    ? `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${item.coverPath}`
    : null;

  function approve() {
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await approveEventAction({ eventId: item.id });
      setPending(false);
      if (!result.ok) setError(result.error);
      else router.refresh();
    });
  }

  function reject() {
    if (!reason.trim()) {
      setError(m.reasonRequired);
      return;
    }
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await rejectEventAction({ eventId: item.id, reason });
      setPending(false);
      if (!result.ok) setError(result.error);
      else router.refresh();
    });
  }

  const { before, after } = item.previousSnapshot ? changedFields(item.previousSnapshot, currentSnapshot(item)) : {};

  return (
    <div className="card flex flex-col gap-3" data-testid="admin-event-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold text-fg">{item.title}</h3>
          <p className="text-sm text-fg-muted">{formatEventDateTimeSlt(item.startsAt)}</p>
          <p className="mt-1 text-xs text-fg-muted">{m.submittedOn} <time dateTime={item.createdAt}>{formatEventDateTimeSlt(item.createdAt)}</time></p>
        </div>
        <div className="flex flex-wrap gap-2">
          {item.isResubmission && <span className="eyebrow text-warning">{m.resubmissionBadge}</span>}
          {item.possibleDuplicate && <span className="eyebrow text-danger">{m.duplicateBadge}</span>}
        </div>
      </div>

      {coverUrl && (
        <Image
          src={coverUrl}
          alt=""
          width={480}
          height={240}
          unoptimized
          className="h-40 w-full rounded-lg object-cover"
        />
      )}

      <p className="text-sm text-fg">{item.summary}</p>
      {item.descriptionMd && <p className="whitespace-pre-wrap text-sm text-fg-muted">{item.descriptionMd}</p>}

      <dl className="grid grid-cols-2 gap-2 text-sm text-fg-muted">
        <div>
          <dt className="font-medium text-fg">{m.submittedBy}</dt>
          <dd>{item.submitterHandle ?? "—"}</dd>
        </div>
        <div>
          <dt className="font-medium text-fg">{m.hostPage}</dt>
          <dd>{item.hostPageName ?? "—"}</dd>
        </div>
        <div>
          <dt className="font-medium text-fg">{m.claimedInstitution}</dt>
          <dd>{item.hostInstitutionName ?? "—"}</dd>
        </div>
        <div>
          <dt className="font-medium text-fg">{m.eventWebsite}</dt>
          <dd className="[overflow-wrap:anywhere]">{isSafeHttpsUrl(item.socialLinks.website) ? item.socialLinks.website : "—"}</dd>
        </div>
        <div>
          <dt className="font-medium text-fg">{m.registrationDomain}</dt>
          <dd>{isSafeHttpsUrl(item.registrationUrl) ? getHostname(item.registrationUrl) : "—"}</dd>
        </div>
        <div>
          <dt className="font-medium text-fg">{m.tags}</dt>
          <dd>{item.tags.length > 0 ? item.tags.join(", ") : "—"}</dd>
        </div>
        <div>
          <dt className="font-medium text-fg">{m.price}</dt>
          <dd>
            {item.priceLkr == null
              ? "—"
              : item.priceLkr === 0
                ? m.priceFree
                : `LKR ${item.priceLkr.toLocaleString("en-LK")}`}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-fg">{m.capacity}</dt>
          <dd>{item.capacity ?? "—"}</dd>
        </div>
        <div>
          <dt className="font-medium text-fg">{m.onlineLink}</dt>
          <dd>{isSafeHttpsUrl(item.onlineUrl) ? getHostname(item.onlineUrl) : "—"}</dd>
        </div>
        <div>
          <dt className="font-medium text-fg">{m.photoAlbumLink}</dt>
          <dd>{isSafeHttpsUrl(item.photoAlbumUrl) ? getHostname(item.photoAlbumUrl) : "—"}</dd>
        </div>
        <div>
          <dt className="font-medium text-fg">{m.socialLinks}</dt>
          <dd className="[overflow-wrap:anywhere]">
            {Object.entries(item.socialLinks).filter(([key, url]) => key !== "website" && isSafeHttpsUrl(url)).map(([, url]) => url).join(" · ") || "—"}
          </dd>
        </div>
      </dl>

      {Object.keys(item.details).length > 0 && (
        <p className="text-sm text-fg-muted">
          <span className="font-medium text-fg">{m.typeDetails}: </span>
          {JSON.stringify(item.details)}
        </p>
      )}

      {item.submitterNote && (
        <p className="text-sm text-fg-muted">
          <span className="font-medium text-fg">{m.submitterNoteLabel}: </span>
          {item.submitterNote}
        </p>
      )}

      {/* A re-review caused only by a section edit snapshots an unchanged event row, so this stays
          hidden; the section diff itself is in the audit log, not here. */}
      {item.isResubmission && before && Object.keys(before).length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium text-fg">{m.whatChanged}</summary>
          <div className="mt-2">
            <Diff before={before} after={after ?? null} />
          </div>
        </details>
      )}

      <AdminNote eventId={item.id} />

      <details>
        <summary className="cursor-pointer text-sm font-medium text-fg">{m.checklistTitle}</summary>
        <ul className="mt-2 list-inside list-disc text-sm text-fg-muted">
          {m.checklist.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </details>

      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="flex flex-wrap items-end gap-2">
        <button type="button" className="btn-primary" disabled={pending} onClick={approve}>
          {m.approve}
        </button>
        <Link href={eventEditPath(item.slug)} prefetch={false} className="btn-secondary">
          {m.editEvent}
        </Link>
        <input
          className="input"
          placeholder={m.reasonLabel}
          value={reason}
          onChange={(ev) => setReason(ev.target.value)}
          disabled={pending}
        />
        <button type="button" className="btn-danger" disabled={pending} onClick={reject}>
          {m.reject}
        </button>
      </div>
    </div>
  );
}

/** FR-ADM-2, -3, -6, -7: the pending-events approval queue. */
export function EventQueue({ items }: { items: EventQueueItem[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-fg-muted">{m.emptyEvents}</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      {items.map((item) => (
        <EventCard key={item.id} item={item} />
      ))}
    </div>
  );
}
