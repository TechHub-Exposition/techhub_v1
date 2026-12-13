"use client";
import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { messages } from "@/lib/messages/en";
import { isSafeHttpsUrl } from "@/lib/safe-url";
import { VerifiedBadge } from "@/lib/verified-badge";
import { reviewSeriesStoryAction } from "./series-actions";
import type { SeriesStoryQueueItem } from "./series-queue";

const m = messages.admin;
const s = messages.series;

function StoryCard({ item, storageUrl }: { item: SeriesStoryQueueItem; storageUrl: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  function review(approve: boolean) {
    if (!approve && !reason.trim()) {
      setError(m.reasonRequired);
      return;
    }
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await reviewSeriesStoryAction({ id: item.id, approve, reason: reason || undefined });
      setPending(false);
      if (!result.ok) setError(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="card flex flex-col gap-3" data-testid="admin-series-story">
      <div>
        <p className="text-sm text-fg-muted">
          {item.series ? (
            <a href={`/p/${item.series.handle}`} target="_blank" rel="noreferrer">
              {item.series.name}
            </a>
          ) : null}{" "}
          <VerifiedBadge verified={Boolean(item.series?.verified)} />
        </p>
        <h3 className="text-lg font-semibold text-fg">
          {item.year} · {item.title}
        </h3>
        {item.heldOn ? <p className="text-sm text-fg-muted">{item.heldOn}</p> : null}
      </div>
      {item.coverPath ? (
        // eslint-disable-next-line @next/next/no-img-element -- images.unoptimized (AGENTS.md Workers constraints)
        <img
          src={`${storageUrl}/storage/v1/object/public/${item.coverPath}`}
          alt=""
          width={320}
          height={180}
          className="rounded-lg"
        />
      ) : null}
      {item.highlight ? <p className="text-sm font-semibold text-fg">{item.highlight}</p> : null}
      {item.story ? <p className="whitespace-pre-wrap text-sm text-fg">{item.story}</p> : null}
      {item.stats.length > 0 ? (
        <p className="text-sm text-fg-muted">{item.stats.map((st) => `${st.label}: ${st.value}`).join(" · ")}</p>
      ) : null}
      {/* Links shown as text so the reviewer sees the exact URL before it goes live. */}
      {[
        [s.photoAlbumUrl, item.photoAlbumUrl],
        [s.recapUrl, item.recapUrl],
      ]
        .filter(([, url]) => url)
        .map(([label, url]) => (
          <p key={label} className="break-all text-sm text-fg-muted">
            {label}: {isSafeHttpsUrl(url) ? <code>{url}</code> : null}
          </p>
        ))}

      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex flex-wrap items-end gap-2">
        <button type="button" className="btn-primary" disabled={pending} onClick={() => review(true)}>
          {m.approve}
        </button>
        <input
          className="input"
          placeholder={m.reasonLabel}
          aria-label={m.reasonLabel}
          value={reason}
          maxLength={500}
          onChange={(ev) => setReason(ev.target.value)}
          disabled={pending}
        />
        <button type="button" className="btn-danger" disabled={pending} onClick={() => review(false)}>
          {m.reject}
        </button>
      </div>
    </div>
  );
}

/** FR-SER-4: admin queue of pending past-edition stories, with the series name. */
export function SeriesStoryQueue({ items, storageUrl }: { items: SeriesStoryQueueItem[]; storageUrl: string }) {
  if (items.length === 0) return <p className="text-fg-muted">{m.storiesEmpty}</p>;
  return (
    <div className="flex flex-col gap-4">
      {items.map((item) => (
        <StoryCard key={item.id} item={item} storageUrl={storageUrl} />
      ))}
    </div>
  );
}
