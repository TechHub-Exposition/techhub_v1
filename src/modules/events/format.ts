/** Event dates in Sri Lanka time (C-4, NFR-L10N-1), e.g. "Sat 12 Dec 2026, 6:00 pm". */
const dateTime = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Colombo",
});

export function formatEventDate(iso: string): string {
  return dateTime.format(new Date(iso));
}
