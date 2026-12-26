import Image from "next/image";

const posterDate = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", timeZone: "Asia/Colombo" });
const POSTER_TONES = ["ink", "bronze", "ink", "champagne", "bronze"] as const;

/** Stable tone per event so a poster keeps its colour on every screen. */
function posterTone(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return POSTER_TONES[hash % POSTER_TONES.length];
}

/**
 * An event's cover, or (UI spec §7) a typographic poster drawn from the event's own title, type and
 * date when the organiser uploaded none. Never another event's artwork: a stock poster misrepresents
 * the event.
 */
export function EventCover({
  coverUrl,
  type,
  alt = "",
  width,
  height,
  className,
  lazy = true,
  title,
  typeName,
  startsAt,
}: {
  coverUrl: string | null;
  type: string | null | undefined;
  alt?: string;
  width: number;
  height: number;
  className?: string;
  lazy?: boolean;
  title?: string;
  typeName?: string | null;
  startsAt?: string | null;
}) {
  if (coverUrl) {
    return <Image src={coverUrl} alt={alt} width={width} height={height} unoptimized loading={lazy ? "lazy" : undefined} className={className} />;
  }
  return (
    <span className={`event-cover-placeholder event-poster ${className ?? ""}`} data-type={type ?? undefined} data-tone={posterTone(title ?? type ?? "")} role={alt ? "img" : undefined} aria-label={alt || undefined}>
      <span className="event-poster-motif" aria-hidden="true" />
      {(typeName || startsAt) && (
        <span className="event-poster-meta" aria-hidden="true">
          <span>{typeName}</span>
          {startsAt ? <span className="event-poster-date">{posterDate.format(new Date(startsAt))}</span> : null}
        </span>
      )}
      {title ? <span className="event-poster-title" aria-hidden="true">{title}</span> : null}
    </span>
  );
}

export function coverUrlFor(storageUrl: string, coverPath: string | null | undefined): string | null {
  return coverPath ? `${storageUrl}/storage/v1/object/public/${coverPath}` : null;
}
