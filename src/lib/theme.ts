/**
 * Light and dark mode. Dark is the default; light is opt-in per device (localStorage). Until the
 * user picks, the site follows prefers-color-scheme and keeps following it if the system changes.
 *
 * THEME_INIT_SCRIPT runs inline in <head> before first paint, so cached (ISR) pages never flash the
 * wrong theme and never need cookies (AGENTS.md rule 7). It must stay a plain string: the session
 * routes' nonce CSP allows it by hash (THEME_INIT_SCRIPT_HASH), and theme.test.ts fails if the two
 * drift apart.
 */
export const THEME_STORAGE_KEY = "techhub-theme";

export type Theme = "light" | "dark";

export const THEME_INIT_SCRIPT = `(function(){var d=document.documentElement,k="${THEME_STORAGE_KEY}",m=window.matchMedia("(prefers-color-scheme: light)");function s(){var t=null;try{t=localStorage.getItem(k)}catch(e){}d.dataset.theme=t==="light"||t==="dark"?t:m.matches?"light":"dark"}s();m.addEventListener("change",s)})()`;

/** sha256 of THEME_INIT_SCRIPT, base64, for script-src. Regenerate if the script changes. */
export const THEME_INIT_SCRIPT_HASH = "sha256-ckDETFDvpeN/aBPfZOFLuel/sXRUUkaL/xgwablxHcQ=";

export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

/** Apply and remember a theme for this device. */
export function setTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Private mode or storage disabled: the choice lasts for this page only.
  }
}
