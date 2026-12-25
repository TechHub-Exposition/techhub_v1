"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore, type CSSProperties } from "react";
import { SNOW_ENDS_AT, SNOW_OFF_KEY, snowState, type SnowState } from "@/lib/christmas-snow";
import { messages } from "@/lib/messages/en";
import "./christmas-snow.css";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const CHANGE_EVENT = "techhub:snow";

// The choice also lives here, so the button still works where storage is blocked.
let turnedOff: boolean | undefined;

function isTurnedOff(): boolean {
  if (turnedOff === undefined) {
    try { turnedOff = window.localStorage.getItem(SNOW_OFF_KEY) === "1"; } catch { turnedOff = false; }
  }
  return turnedOff;
}

function setTurnedOff(off: boolean) {
  turnedOff = off;
  try {
    if (off) window.localStorage.setItem(SNOW_OFF_KEY, "1");
    else window.localStorage.removeItem(SNOW_OFF_KEY);
  } catch { /* lasts for this page only */ }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void) {
  const motion = window.matchMedia(REDUCED_MOTION);
  // An open tab stops at the end time too; the visibility check covers a device that slept through it.
  const timer = window.setTimeout(onChange, Math.max(0, SNOW_ENDS_AT - Date.now()));
  motion.addEventListener("change", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    window.clearTimeout(timer);
    motion.removeEventListener("change", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
    document.removeEventListener("visibilitychange", onChange);
  };
}

const serverState = (): SnowState => "none";

// Fixed spread instead of Math.random(), so renders stay pure. 37 and 40 share no factor, so the
// columns are evenly filled without reading as a diagonal. Phones show the first 22 (CSS).
const FLAKES = Array.from({ length: 40 }, (_, i) => {
  const near = i % 4 === 0; // larger, faster, drawn as a crystal; the rest are soft dots
  const fall = near ? 13 + (i % 5) : 19 + ((i * 7) % 11);
  return {
    crystal: near,
    style: {
      "--x": `${(((i * 37) % 40) + 0.5) * (100 / 40)}%`,
      "--size": near ? `${14 + (i % 3) * 3}px` : `${3 + (i % 3)}px`,
      "--fall": `${fall}s`,
      "--delay": `${-((i * 5.3) % fall)}s`,
      "--sway": `${3.5 + (i % 4)}s`,
      "--alpha": near ? 0.6 : 0.4 + (i % 3) * 0.12,
    } as CSSProperties,
  };
});

function Crystal() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17M9.5 3.8 12 6.3l2.5-2.5M9.5 20.2l2.5-2.5 2.5 2.5M3.4 10.6l3.4-.9-.9-3.4M20.6 13.4l-3.4.9.9 3.4M5.9 17.7l.9-3.4-3.4-.9M18.1 6.3l-.9 3.4 3.4.9" />
    </svg>
  );
}

/**
 * Snow over the public pages until SNOW_ENDS_AT, with a button to turn it off (WCAG 2.2.2: anything
 * that moves on its own for over 5 seconds needs one). Nothing in the server HTML, so cached pages
 * stay as they are.
 */
export function ChristmasSnow() {
  const pathname = usePathname();
  const state = useSyncExternalStore(
    subscribe,
    () => snowState({
      now: Date.now(),
      pathname,
      reducedMotion: window.matchMedia(REDUCED_MOTION).matches,
      turnedOff: isTurnedOff(),
    }),
    serverState,
  );
  if (state === "none") return null;

  const on = state === "on";
  const label = on ? messages.christmasSnow.turnOff : messages.christmasSnow.turnOn;
  return (
    <>
      {on && (
        <div className="snow" aria-hidden="true">
          {FLAKES.map(({ crystal, style }, i) => (
            <span key={i} className="snow-flake" style={style}>
              <span className={crystal ? "snow-crystal" : "snow-dot"}>{crystal && <Crystal />}</span>
            </span>
          ))}
        </div>
      )}
      <button type="button" className="snow-toggle" data-on={on} onClick={() => setTurnedOff(on)} aria-label={label} title={label}>
        <Crystal />
      </button>
    </>
  );
}
