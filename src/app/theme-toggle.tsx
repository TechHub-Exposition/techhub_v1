"use client";

import { useSyncExternalStore } from "react";
import { messages } from "@/lib/messages/en";
import { currentTheme, setTheme, type Theme } from "@/lib/theme";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

const serverTheme = (): Theme => "dark";

/**
 * Light/dark switch in the top bar. The head script has already applied the theme; this only flips
 * it. Both icons are in the server HTML and CSS shows the right one, so cached pages never show the
 * wrong icon before hydration.
 */
export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, currentTheme, serverTheme);
  const next: Theme = theme === "light" ? "dark" : "light";
  const label = next === "light" ? messages.nav.themeToLight : messages.nav.themeToDark;
  return (
    <button type="button" className="app-theme-toggle" onClick={() => setTheme(next)} aria-label={label} title={label}>
      <svg className="theme-toggle-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
      <svg className="theme-toggle-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
      </svg>
    </button>
  );
}
