"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { messages } from "@/lib/messages/en";
import {
  DISMISS_KEY,
  VIEWS_KEY,
  isIosSafari,
  shouldOffer,
  showsOnScreen,
  type InstallPlatform,
} from "@/lib/install-prompt";

// Chromium's install event; not in lib.dom yet.
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const PHONE = "(width < 48rem)";
const SHOW_DELAY_MS = 1500;

// Some browsers throw on any storage access (private modes, blocked cookies): treat that as empty.
function read(storage: () => Storage, key: string): string | null {
  try { return storage().getItem(key); } catch { return null; }
}
function write(storage: () => Storage, key: string, value: string) {
  try { storage().setItem(key, value); } catch { /* not remembered; the sheet may come back */ }
}
const local = () => window.localStorage;
const session = () => window.sessionStorage;

function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

/**
 * Sheet that offers to install Techhub: above the tab bar on phones, a card in the bottom-right
 * corner on desktop (src/lib/install-prompt.ts has
 * the rules). Renders nothing on the server, so cached pages stay identical for every visitor.
 */
export function InstallPrompt() {
  const pathname = usePathname();
  const deferred = useRef<BeforeInstallPromptEvent | null>(null);
  const [platform, setPlatform] = useState<InstallPlatform>("none");
  const [open, setOpen] = useState(false);

  // Platform: Chromium tells us when it can install; iOS Safari never does, so detect it.
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // keep Chrome's own mini-infobar away; our sheet replaces it
      deferred.current = e as BeforeInstallPromptEvent;
      setPlatform("prompt");
    };
    const onInstalled = () => {
      deferred.current = null;
      setPlatform("none");
      setOpen(false);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    const ios = isIosSafari(navigator.userAgent, navigator.maxTouchPoints);
    const t = ios ? window.setTimeout(() => setPlatform("ios"), 0) : undefined;
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      window.clearTimeout(t);
    };
  }, []);

  // Count page views in this visit, once per route (the ref stops React's dev double-run counting twice).
  const counted = useRef<string | null>(null);
  useEffect(() => {
    if (counted.current === pathname) return;
    counted.current = pathname;
    const views = Number(read(session, VIEWS_KEY) ?? "0") + 1;
    write(session, VIEWS_KEY, String(views));
  }, [pathname]);

  useEffect(() => {
    const offer = shouldOffer({
      platform,
      standalone: isStandalone(),
      pathname,
      pageViews: Number(read(session, VIEWS_KEY) ?? "0"),
      dismissedAt: read(local, DISMISS_KEY),
      now: Date.now(),
    });
    const t = window.setTimeout(() => setOpen(offer && showsOnScreen(platform, window.matchMedia(PHONE).matches)), offer ? SHOW_DELAY_MS : 0);
    return () => window.clearTimeout(t);
  }, [platform, pathname]);

  if (!open) return null;

  const dismiss = () => {
    write(local, DISMISS_KEY, String(Date.now()));
    setOpen(false);
  };

  const install = async () => {
    const e = deferred.current;
    if (!e) return dismiss();
    deferred.current = null; // prompt() works once per event
    setOpen(false);
    await e.prompt();
    const { outcome } = await e.userChoice;
    if (outcome === "dismissed") write(local, DISMISS_KEY, String(Date.now()));
    setPlatform("none");
  };

  const t = messages.installPrompt;
  return (
    <aside className="install-sheet" aria-labelledby="install-sheet-title">
      {/* eslint-disable-next-line @next/next/no-img-element -- images.unoptimized; static app icon */}
      <img src="/icons/icon-192.png" alt="" width={48} height={48} className="install-sheet-icon" />
      <div className="install-sheet-text">
        <p id="install-sheet-title" className="install-sheet-title">{t.title}</p>
        {platform === "ios" ? (
          <ol className="install-sheet-steps">
            <li>
              {t.iosStepShare}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="install-sheet-share">
                <path d="M12 3v12M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
              </svg>
            </li>
            <li>{t.iosStepAdd}</li>
          </ol>
        ) : (
          <p className="install-sheet-body">{window.matchMedia(PHONE).matches ? t.body : t.bodyDesktop}</p>
        )}
      </div>
      <div className="install-sheet-actions">
        {platform === "prompt" && (
          <button type="button" className="install-sheet-install" onClick={install}>{t.install}</button>
        )}
        <button type="button" className="install-sheet-later" onClick={dismiss}>{t.notNow}</button>
      </div>
    </aside>
  );
}
