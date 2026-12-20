import { NextResponse, type NextRequest } from "next/server";
import { messages } from "@/lib/messages/en";
import { PROD_ORIGIN } from "@/lib/robots-headers";
import { safeNextPath } from "@/lib/safe-next";
import { baseSecurityHeaders, buildStaticCsp } from "@/lib/security-headers";

/**
 * Pre-launch "coming soon" gate (docs/runbooks/coming-soon.md).
 *
 * On while the Worker secret COMING_SOON_KEY is set; off when it is deleted. Deleting a secret
 * deploys a new Worker version, so turning the gate off at launch needs no release.
 *
 * While on, every request without the tester cookie gets the coming-soon page. Testers open
 * `/preview?key=<COMING_SOON_KEY>` once: that sets an httpOnly cookie holding a hash of the key, so
 * rotating the secret logs every tester out. `/preview?exit=1` clears it (to see what visitors see).
 *
 * Cost: one cookie read and one cached hash compare per request, no database call (Workers Free
 * allows 10 ms CPU). This hides the site; it is not access control. Postgres RLS still guards data,
 * and the Supabase Data API stays reachable with the public key as always.
 */

export const PREVIEW_PATH = "/preview";
export const PREVIEW_COOKIE = "techhub_preview";
export const MIN_KEY_LENGTH = 24;
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

// Paths that work for everyone while the gate is on. robots.txt stays reachable so crawlers can
// read the gate's noindex; /api/revalidate is how `make seed-import` refreshes prod's cache; the
// IndexNow key file is rewritten from /{key}.txt (next.config.ts). The web app manifest is fetched
// without cookies, so testers' installs need it open. Static files under /images, /og, /fonts and
// /icons are served by Workers Assets before the Worker runs; they are listed for local `next dev`.
const OPEN_PATHS = new Set(["/robots.txt", "/api/revalidate", "/manifest.webmanifest"]);
const OPEN_PREFIXES = ["/images/", "/og/", "/fonts/", "/icons/"];
const INDEXNOW_KEY_FILE = /^\/[A-Za-z0-9-]{8,128}\.txt$/;

export function isGateEnabled(key: string | undefined): key is string {
  return typeof key === "string" && key.length > 0;
}

export function isOpenPath(pathname: string): boolean {
  return (
    OPEN_PATHS.has(pathname) ||
    OPEN_PREFIXES.some((p) => pathname.startsWith(p)) ||
    INDEXNOW_KEY_FILE.test(pathname)
  );
}

let cachedToken: { key: string; token: Promise<string> } | undefined;

/** The cookie value for a key: SHA-256 of the key, hex, cached per isolate. */
export function previewToken(key: string): Promise<string> {
  if (cachedToken?.key !== key) {
    const token = crypto.subtle
      .digest("SHA-256", new TextEncoder().encode(`techhub-preview:${key}`))
      .then((buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join(""));
    cachedToken = { key, token };
  }
  return cachedToken.token;
}

/**
 * Returns the response for a gated request, or null to let the request through. `key` is
 * process.env.COMING_SOON_KEY and `launchAtSetting` process.env.COMING_SOON_LAUNCH_AT; they are
 * passed in so tests don't touch the environment.
 */
export async function comingSoonGate(
  request: NextRequest,
  key: string | undefined,
  launchAtSetting?: string,
): Promise<NextResponse | null> {
  if (!isGateEnabled(key)) return null;
  const { pathname, searchParams } = request.nextUrl;
  const usableKey = key.length >= MIN_KEY_LENGTH;
  const token = await previewToken(key);
  const secure = request.nextUrl.protocol === "https:";

  if (pathname === PREVIEW_PATH) {
    if (searchParams.get("exit") === "1") {
      const res = redirect(request, "/");
      res.cookies.set(PREVIEW_COOKIE, "", { path: "/", maxAge: 0, httpOnly: true, secure, sameSite: "lax" });
      return res;
    }
    if (usableKey && searchParams.get("key") === key) {
      // 303 to a clean URL, so the key leaves the address bar and history.
      const res = redirect(request, safeNextPath(searchParams.get("next")));
      res.cookies.set(PREVIEW_COOKIE, token, {
        path: "/",
        maxAge: COOKIE_MAX_AGE,
        httpOnly: true,
        secure,
        sameSite: "lax",
      });
      return res;
    }
    return comingSoonResponse(launchAtSetting);
  }

  if (usableKey && request.cookies.get(PREVIEW_COOKIE)?.value === token) return null;
  if (isOpenPath(pathname)) return null;
  return comingSoonResponse(launchAtSetting);
}

function redirect(request: NextRequest, path: string): NextResponse {
  const res = NextResponse.redirect(new URL(path, request.url), 303);
  res.headers.set("Cache-Control", "private, no-store");
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}

/**
 * 200 with noindex rather than 503: the gate may stay up for weeks, and Google treats a long 503
 * as an outage (it slows crawling and eventually drops URLs anyway). A 200 also lets a shared link
 * unfurl with the Open Graph card below. no-store, so nobody keeps the gate page after launch.
 */
export function comingSoonResponse(launchAtSetting?: string): NextResponse {
  const headers: Record<string, string> = Object.fromEntries(
    [...baseSecurityHeaders(), { key: "Content-Security-Policy-Report-Only", value: buildStaticCsp() }].map(
      (h) => [h.key, h.value],
    ),
  );
  return new NextResponse(comingSoonHtml(launchAtSetting), {
    status: 200,
    headers: {
      ...headers,
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

/**
 * Launch moment the countdown counts to, unless the Worker secret COMING_SOON_LAUNCH_AT holds a
 * valid ISO time with an offset (e.g. 2026-12-21T18:00:00+05:30). The secret lets the launch move
 * without a release; an invalid value falls back to this default.
 */
export const LAUNCH_AT = "2026-12-21T18:00:00+05:30";

const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$/;

export function resolveLaunchAt(setting: string | undefined): string {
  const value = setting?.trim();
  return value && ISO_WITH_OFFSET.test(value) && Number.isFinite(Date.parse(value)) ? value : LAUNCH_AT;
}

/** "21 December" and "21 December 2026 · 6:00 PM", in Sri Lanka time (C-4). */
export function launchLabels(launchAt: string): { day: string; when: string } {
  const date = new Date(launchAt);
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "Asia/Colombo" }).format(date);
  const year = new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone: "Asia/Colombo" }).format(date);
  const time = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Colombo" }).format(date);
  return { day, when: `${day} ${year} · ${time}` };
}

const esc = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/**
 * The countdown page, from the design the lead supplied on 2026-12-15. Self-contained: inline CSS
 * and script (the static CSP allows both), Satoshi from /fonts (public/, no third-party font host).
 * When the clock reaches zero it offers a link to `/`, which opens the site once the gate is off.
 */
// Built once per launch time per isolate: the Intl formatting is the only real CPU cost here.
let cachedHtml: { launchAt: string; html: string } | undefined;

export function comingSoonHtml(launchAtSetting?: string): string {
  const launchAt = resolveLaunchAt(launchAtSetting);
  if (cachedHtml?.launchAt !== launchAt) cachedHtml = { launchAt, html: renderHtml(launchAt) };
  return cachedHtml.html;
}

function renderHtml(launchAt: string): string {
  const m = messages.comingSoon;
  const { day, when } = launchLabels(launchAt);
  const og = `${PROD_ORIGIN}/og/default.png`;
  const unit = (id: string, label: string, active = false) => `
<div class="time-card${active ? " time-card--active" : ""}">
<div class="flip-stage" id="${id}-stage">
<div class="flip-half flip-half--top"><span class="flip-digit" data-role="static-top">00</span></div>
<div class="flip-half flip-half--bottom"><span class="flip-digit" data-role="static-bottom">00</span></div>
<div class="flip-half flip-half--top flip-flap flip-flap--top" aria-hidden="true"><span class="flip-digit" data-role="flap-top">00</span></div>
<div class="flip-half flip-half--bottom flip-flap flip-flap--bottom" aria-hidden="true"><span class="flip-digit" data-role="flap-bottom">00</span></div>
</div>
<span class="time-label">${esc(label)}</span>
</div>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#0c0c0c">
<title>${esc(m.title(day))}</title>
<meta name="description" content="${esc(m.description(day))}">
<meta property="og:title" content="${esc(m.title(day))}">
<meta property="og:description" content="${esc(m.description(day))}">
<meta property="og:image" content="${og}">
<meta property="og:url" content="${PROD_ORIGIN}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico">
<link rel="preload" href="/fonts/satoshi-variable.woff2" as="font" type="font/woff2" crossorigin>
<style>${CSS}</style>
</head>
<body id="top">
<a class="skip-link" href="#main-content">${esc(m.skip)}</a>
<main class="container" id="main-content" tabindex="-1">
<span class="brand-badge">${esc(m.badge)}</span>
<div class="prelaunch-view" id="prelaunch-view">
<h1 class="headline"><span class="headline-line">${esc(m.heading)}</span> <span class="headline-line headline-accent">${esc(m.headingAccent(day))}</span></h1>
<p class="lead">${esc(m.body)}</p>
<section aria-label="${esc(m.countdownLabel)}">
<div class="countdown-grid" role="timer" aria-live="off">${unit("days", m.units.days)}${unit("hours", m.units.hours)}${unit("minutes", m.units.minutes)}${unit("seconds", m.units.seconds, true)}
</div>
</section>
<p class="launch-meta"><span class="pulse-dot" aria-hidden="true"></span><time datetime="${launchAt}">${esc(m.launchAt(when))}</time></p>
</div>
<section class="live-view" id="live-view" aria-live="polite" hidden>
<h1 class="live-heading">${esc(m.liveHeading)} <span class="live-heading-accent">${esc(m.liveAccent)}</span></h1>
<p class="live-subtext"><a class="live-cta" href="/">${esc(m.liveCta)}</a></p>
</section>
</main>
<script>${script(launchAt)}</script>
</body>
</html>`;
}

function script(launchAt: string): string {
  // JSON.stringify plus "<" escaping keeps the value inert inside <script>.
  return `(function(){
var target=new Date(${JSON.stringify(launchAt).replace(/</g, "\\u003c")}).getTime();
var reduced=window.matchMedia?window.matchMedia("(prefers-reduced-motion: reduce)"):{matches:false};
function unit(id){
var stage=document.getElementById(id+"-stage");
var q=function(r){return stage.querySelector('[data-role="'+r+'"]');};
var st=q("static-top"),sb=q("static-bottom"),ft=q("flap-top"),fb=q("flap-bottom");
var current=null,timer=null;
function now(v){if(timer!==null){clearTimeout(timer);timer=null;}stage.classList.remove("is-flipping");st.textContent=sb.textContent=ft.textContent=fb.textContent=v;current=v;}
return function(v){
if(current===null||reduced.matches){now(v);return;}
if(v===current)return;
if(timer!==null){clearTimeout(timer);timer=null;}
var prev=current;current=v;
stage.classList.remove("is-flipping");
st.textContent=v;sb.textContent=prev;ft.textContent=prev;fb.textContent=v;
void stage.offsetWidth;stage.classList.add("is-flipping");
timer=setTimeout(function(){sb.textContent=v;stage.classList.remove("is-flipping");timer=null;},480);
};}
var units={d:unit("days"),h:unit("hours"),m:unit("minutes"),s:unit("seconds")};
var pad=function(n){return String(n).padStart(2,"0");};
var last=-1,id=null;
function live(){document.getElementById("prelaunch-view").hidden=true;document.getElementById("live-view").hidden=false;if(id!==null){clearInterval(id);id=null;}}
function tick(){
var left=target-Date.now();
if(!isFinite(target)||left<=0){live();return;}
var t=Math.ceil(left/1000);if(t===last)return;last=t;
units.d(pad(Math.floor(t/86400)));units.h(pad(Math.floor(t%86400/3600)));units.m(pad(Math.floor(t%3600/60)));units.s(pad(t%60));
}
tick();
if(isFinite(target)&&target-Date.now()>0)id=setInterval(tick,250);
})();`;
}

// Colours are the Exposition tokens (src/app/globals.css); layout from the supplied design.
const CSS = `
@font-face{font-family:Satoshi;src:url(/fonts/satoshi-variable.woff2) format("woff2");font-weight:300 900;font-display:swap}
:root{color-scheme:dark;--bg:#0c0c0c;--surface:#121212;--gold:#c9a25f;--gold-light:#e8c896;--white:#fff;--body:#d4d4d8;--muted:#9a9a9a;--gold-border:rgba(201,162,95,.3);--gold-glow:rgba(201,162,95,.15);--font-sans:Satoshi,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
*,*::before,*::after{box-sizing:border-box}
html{background-color:var(--bg);color:var(--body);font-family:var(--font-sans);-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
body{margin:0;min-height:100vh;min-height:100svh;background-color:var(--bg);background-image:radial-gradient(ellipse 72% 58% at 50% 48%,var(--gold-glow) 0%,var(--bg) 72%);background-repeat:no-repeat;display:flex;align-items:center;justify-content:center;padding:clamp(1.5rem,4vw,3rem) clamp(.75rem,3.5vw,2rem);line-height:1.5}
.skip-link{position:absolute;left:1rem;top:-4rem;background-color:var(--surface);color:var(--gold-light);border:1px solid var(--gold);padding:.5rem .875rem;font-size:.875rem;font-weight:600;text-decoration:none;border-radius:999px;z-index:100}
.skip-link:focus{top:1rem}
:focus-visible{outline:2px solid var(--gold-light);outline-offset:4px}
.container{width:100%;max-width:46rem;margin:0 auto;text-align:center;display:flex;flex-direction:column;align-items:center}
.container:focus{outline:none}
.brand-badge{display:inline-flex;align-items:center;justify-content:center;padding:.4375rem 1.125rem;background-color:var(--surface);border:1px solid var(--gold-border);border-radius:999px;color:var(--gold-light);font-size:.8125rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
.headline{margin:clamp(1.5rem,3.5vw,2.25rem) 0 0;font-size:clamp(2rem,5.2vw,3.5rem);font-weight:800;letter-spacing:-.025em;line-height:1.12;color:var(--white)}
.headline-line{display:block}
.headline-accent,.live-heading-accent{background:linear-gradient(135deg,#b8894f,#e8c896);-webkit-background-clip:text;background-clip:text;color:transparent}
.lead{margin:1.125rem auto 0;max-width:50ch;font-size:clamp(.95rem,1.8vw,1.0625rem);font-weight:500;line-height:1.6;color:var(--body)}
.countdown-grid{width:100%;margin-top:clamp(2rem,5vw,3rem);display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:clamp(.5rem,2.2vw,1.25rem)}
.time-card{background-color:var(--surface);border:1px solid var(--gold-border);border-radius:18px;padding:clamp(.75rem,2.5vw,1.25rem) clamp(.375rem,1.5vw,.875rem) clamp(.875rem,2.5vw,1.375rem);display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:0}
.time-card--active{border-color:var(--gold);box-shadow:0 0 0 4px var(--gold-glow)}
.flip-stage{position:relative;width:100%;height:clamp(2.875rem,10vw,5.25rem);perspective:520px;border-radius:10px;background-color:var(--bg);border:1px solid var(--gold-border)}
.flip-stage::before,.flip-stage::after{content:"";position:absolute;top:50%;width:4px;height:8px;transform:translateY(-50%);background-color:var(--bg);border:1px solid var(--gold-border);z-index:6;pointer-events:none}
.flip-stage::before{left:-1px;border-radius:0 3px 3px 0}
.flip-stage::after{right:-1px;border-radius:3px 0 0 3px}
.flip-half{position:absolute;left:0;right:0;height:50%;overflow:hidden;background-color:var(--surface);backface-visibility:hidden;-webkit-backface-visibility:hidden;z-index:1}
.flip-half--top{top:0;border-radius:9px 9px 0 0;border-bottom:1px solid var(--bg)}
.flip-half--bottom{bottom:0;border-radius:0 0 9px 9px;border-top:1px solid var(--gold-border)}
.flip-digit{position:absolute;left:0;right:0;height:200%;display:flex;align-items:center;justify-content:center;font-size:clamp(1.625rem,6vw,3.5rem);font-weight:700;line-height:1;letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:var(--gold-light);user-select:none}
.flip-half--top .flip-digit{top:0}
.flip-half--bottom .flip-digit{bottom:0}
.flip-flap{pointer-events:none;opacity:0}
.flip-flap--top{z-index:3;transform-origin:bottom center;transform:rotateX(0deg)}
.flip-flap--bottom{z-index:4;transform-origin:top center;transform:rotateX(90deg)}
.flip-stage.is-flipping .flip-flap--top{animation:pageTurnTop 240ms ease-in forwards}
.flip-stage.is-flipping .flip-flap--bottom{animation:pageTurnBottom 240ms ease-out 240ms forwards}
@keyframes pageTurnTop{0%{transform:rotateX(0deg);opacity:1}99%{opacity:1}100%{transform:rotateX(-90deg);opacity:0}}
@keyframes pageTurnBottom{0%{transform:rotateX(90deg);opacity:0}1%{opacity:1}100%{transform:rotateX(0deg);opacity:1}}
.time-label{margin-top:clamp(.5rem,1.6vw,.75rem);font-size:clamp(.625rem,1.8vw,.8125rem);font-weight:500;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}
.launch-meta{margin:clamp(1.75rem,4vw,2.5rem) 0 0;display:inline-flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:.625rem;font-size:clamp(.875rem,1.8vw,.96875rem);font-weight:500;color:var(--gold)}
.pulse-dot{width:.5rem;height:.5rem;border-radius:50%;background-color:var(--gold-light);box-shadow:0 0 0 4px var(--gold-glow);flex-shrink:0;animation:dotPulse 2.2s ease-in-out infinite}
@keyframes dotPulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(.78);opacity:.55}}
.prelaunch-view{width:100%}
.prelaunch-view[hidden],.live-view[hidden]{display:none}
.live-view{width:100%;margin-top:clamp(1.75rem,4vw,2.5rem);padding:clamp(2rem,5vw,3rem) clamp(1.25rem,4vw,2.5rem);background-color:var(--surface);border:1px solid var(--gold);border-radius:18px;box-shadow:0 0 0 4px var(--gold-glow)}
.live-heading{margin:0;font-size:clamp(1.75rem,4.8vw,3rem);font-weight:800;letter-spacing:-.025em;line-height:1.18;color:var(--white)}
.live-heading-accent{display:block;margin-top:.35rem}
.live-subtext{margin:1.5rem auto 0}
.live-cta{display:inline-block;border:1px solid var(--gold);color:var(--gold);border-radius:999px;padding:12px 24px;font-size:.8125rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;text-decoration:none}
.live-cta:hover{background:rgba(201,162,95,.1);box-shadow:0 0 20px rgba(201,162,95,.3)}
@media (prefers-reduced-motion:reduce){.pulse-dot{animation:none}.flip-stage.is-flipping .flip-flap--top,.flip-stage.is-flipping .flip-flap--bottom{animation:none;opacity:0}}
`;
