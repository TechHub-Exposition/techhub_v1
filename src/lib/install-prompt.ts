/**
 * "Add Techhub to your home screen" prompt (src/app/install-prompt.tsx): on phones, and on desktop
 * browsers that can install the site themselves (Chrome, Edge).
 *
 * Chromium browsers fire `beforeinstallprompt` once the site is installable (manifest + icons), and
 * the app shows its own sheet that calls `prompt()`. Safari on iPhone and iPad has no such event,
 * so there the sheet explains Share > Add to Home Screen instead. Everything here is decided in the
 * browser: public pages are cached and never read cookies (AGENTS.md rule 7).
 */

export type InstallPlatform = "prompt" | "ios" | "none";

/** Days the sheet stays hidden after "Not now". */
export const DISMISS_DAYS = 14;
/** Page views in one visit before the sheet appears, so a first visit isn't interrupted. */
export const MIN_PAGE_VIEWS = 2;
export const DISMISS_KEY = "techhub_install_dismissed_at";
export const VIEWS_KEY = "techhub_install_views";

// Event pages are shared links (their phone register bar sits where the sheet would), and the
// auth, admin and form routes are mid-task. The sheet waits for an ordinary browsing page.
const QUIET_PREFIXES = ["/e", "/auth", "/login", "/admin", "/submit", "/me", "/preview"];

export function isQuietPath(pathname: string): boolean {
  return QUIET_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * iPhone or iPad Safari, the one iOS browser where Add to Home Screen opens the site as an app.
 * iPadOS reports itself as a Mac, so a Mac with touch is an iPad. Chrome, Firefox and Edge on iOS
 * (CriOS, FxiOS, EdgiOS) and in-app browsers (Instagram, Facebook, LinkedIn) are left out: their
 * menus differ or have no such item.
 */
export function isIosSafari(userAgent: string, maxTouchPoints: number): boolean {
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  if (!ios) return false;
  if (!/Safari\//.test(userAgent)) return false;
  return !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|FBAN|FBAV|Instagram|LinkedInApp|Line\//.test(userAgent);
}

export function wasDismissedRecently(dismissedAt: string | null, now: number): boolean {
  if (!dismissedAt) return false;
  const at = Number(dismissedAt);
  if (!Number.isFinite(at)) return false;
  return now - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
}

/**
 * Phones get the sheet on every supported platform. Desktop gets it only where the browser can
 * install in one click (`beforeinstallprompt`: Chrome, Edge); Mac Safari and Firefox have no such
 * event, and a set of manual steps is too much to ask from a desktop card.
 */
export function showsOnScreen(platform: InstallPlatform, isPhone: boolean): boolean {
  return isPhone || platform === "prompt";
}

export function shouldOffer(input: {
  platform: InstallPlatform;
  standalone: boolean;
  pathname: string;
  pageViews: number;
  dismissedAt: string | null;
  now: number;
}): boolean {
  if (input.platform === "none" || input.standalone) return false;
  if (isQuietPath(input.pathname)) return false;
  if (input.pageViews < MIN_PAGE_VIEWS) return false;
  return !wasDismissedRecently(input.dismissedAt, input.now);
}
