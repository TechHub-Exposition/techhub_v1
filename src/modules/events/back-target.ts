/** Pages that only led here (sign-in), so going back to them makes no sense. */
const PASS_THROUGH = /^\/(login|auth)(\/|$)/;

/**
 * The history entry the event page's back link returns to: the closest earlier page that is not this
 * page (its #comments and #registration links add entries too) or a sign-in step. Null when there is none.
 */
export function backTarget(entries: { url: string | null; key: string }[], index: number): string | null {
  const path = (url: string | null | undefined) => (url ? new URL(url).pathname : null);
  const here = path(entries[index]?.url);
  for (let i = index - 1; i >= 0; i--) {
    const pathname = path(entries[i].url);
    if (pathname && pathname !== here && !PASS_THROUGH.test(pathname)) return entries[i].key;
  }
  return null;
}
