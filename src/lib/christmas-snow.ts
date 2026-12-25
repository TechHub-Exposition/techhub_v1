/**
 * Christmas 2026 snow (src/app/christmas-snow.tsx). The end time is checked in the visitor's
 * browser: public pages are cached and prod changes only through a release, so nothing on the server
 * could switch it off on time. After the end it renders nothing; the files can then be deleted.
 */

/** End of December 27 in Sri Lanka. */
export const SNOW_ENDS_AT = Date.parse("2026-12-28T00:00:00+05:30");
export const SNOW_OFF_KEY = "techhub_snow_off";

// Forms, sign-in and admin work: no moving decoration while someone types.
const QUIET_PREFIXES = ["/admin", "/auth", "/login", "/me", "/submit"];

export type SnowState = "none" | "off" | "on";

export function snowState(input: {
  now: number;
  pathname: string;
  reducedMotion: boolean;
  turnedOff: boolean;
}): SnowState {
  if (input.now >= SNOW_ENDS_AT || input.reducedMotion) return "none";
  if (QUIET_PREFIXES.some((p) => input.pathname === p || input.pathname.startsWith(`${p}/`))) return "none";
  return input.turnedOff ? "off" : "on";
}
