const SLT_TIME_ZONE = "Asia/Colombo";

/**
 * C-4: Format timestamptz values in Asia/Colombo (SLT) regardless of server or test timezone.
 */
export function formatEventDateTimeSlt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  const formatted = new Intl.DateTimeFormat("en-LK", {
    timeZone: SLT_TIME_ZONE,
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);

  return `${formatted} SLT`;
}
