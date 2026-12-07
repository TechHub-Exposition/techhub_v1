/**
 * C-4: event times are entered and shown in Sri Lanka time (UTC+05:30, no DST), whatever the
 * browser's or the Worker's own timezone. `<input type="datetime-local">` has no offset, so these
 * convert between its "YYYY-MM-DDTHH:mm" value and an ISO timestamp with an explicit +05:30.
 */
const SLT_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/** ISO timestamp -> "YYYY-MM-DDTHH:mm" wall-clock time in SLT. */
export function toSltInputValue(iso: string): string {
  const d = new Date(new Date(iso).getTime() + SLT_OFFSET_MS);
  return d.toISOString().slice(0, 16);
}

/** "YYYY-MM-DDTHH:mm" read as SLT -> ISO timestamp with offset; "" stays "". */
export function fromSltInputValue(value: string): string {
  return value ? `${value}:00+05:30` : "";
}
