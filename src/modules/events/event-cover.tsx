import Image from "next/image";
import { EventTypeIcon } from "./type-icons";

/**
 * An event's cover, or (UI spec §7) a gold-gradient placeholder with the event-type icon when the
 * organiser uploaded none. Never another event's artwork: a stock poster misrepresents the event.
 */
export function EventCover({
  coverUrl,
  type,
  alt = "",
  width,
  height,
  className,
  lazy = true,
}: {
  coverUrl: string | null;
  type: string | null | undefined;
  alt?: string;
  width: number;
  height: number;
  className?: string;
  lazy?: boolean;
}) {
  if (coverUrl) {
    return <Image src={coverUrl} alt={alt} width={width} height={height} unoptimized loading={lazy ? "lazy" : undefined} className={className} />;
  }
  return (
    <span className={`event-cover-placeholder ${className ?? ""}`} data-type={type ?? undefined} role={alt ? "img" : undefined} aria-label={alt || undefined}>
      <EventTypeIcon type={type} className="event-cover-placeholder-icon" />
    </span>
  );
}

export function coverUrlFor(storageUrl: string, coverPath: string | null | undefined): string | null {
  return coverPath ? `${storageUrl}/storage/v1/object/public/${coverPath}` : null;
}
