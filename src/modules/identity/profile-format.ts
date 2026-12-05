/** Pure helpers for profile display. No server or client imports, so both sides and tests use them. */

/** FR-PRO-2: 3 to 30 chars of [a-z0-9_]. Matches the profiles.handle CHECK. */
export const HANDLE_RE = /^[a-z0-9_]{3,30}$/;

/** Lowercased handle if it can exist, else null (lets the route 404 without a DB call). */
export function normalizeHandle(raw: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  const handle = decoded.trim().toLowerCase();
  return HANDLE_RE.test(handle) ? handle : null;
}

/** Up to two initials from the display name, for the avatar fallback. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  const out = letters.map((w) => Array.from(w)[0] ?? "").join("").toUpperCase();
  return out || "?";
}

/** "December 2026", in Sri Lanka time (C-4) whatever the server's zone. */
export function formatJoinedMonth(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "Asia/Colombo" }).format(
    new Date(iso),
  );
}
