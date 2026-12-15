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
// IndexNow key file is rewritten from /{key}.txt (next.config.ts). Static files under /images and
// /og are served by Workers Assets before the Worker runs; they are listed for local `next dev`.
const OPEN_PATHS = new Set(["/robots.txt", "/api/revalidate"]);
const OPEN_PREFIXES = ["/images/", "/og/"];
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
 * process.env.COMING_SOON_KEY; pass it in so tests don't touch the environment.
 */
export async function comingSoonGate(request: NextRequest, key: string | undefined): Promise<NextResponse | null> {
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
    return comingSoonResponse();
  }

  if (usableKey && request.cookies.get(PREVIEW_COOKIE)?.value === token) return null;
  if (isOpenPath(pathname)) return null;
  return comingSoonResponse();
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
export function comingSoonResponse(): NextResponse {
  const headers: Record<string, string> = Object.fromEntries(
    [...baseSecurityHeaders(), { key: "Content-Security-Policy-Report-Only", value: buildStaticCsp() }].map(
      (h) => [h.key, h.value],
    ),
  );
  return new NextResponse(comingSoonHtml(), {
    status: 200,
    headers: {
      ...headers,
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

export function comingSoonHtml(): string {
  const m = messages.comingSoon;
  const og = `${PROD_ORIGIN}/og/default.png`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="dark">
<title>${m.title}</title>
<meta name="description" content="${messages.brand.tagline}">
<meta property="og:title" content="${m.title}">
<meta property="og:description" content="${messages.brand.tagline}">
<meta property="og:image" content="${og}">
<meta property="og:url" content="${PROD_ORIGIN}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico">
<style>
*{box-sizing:border-box;margin:0}
html,body{height:100%}
body{background:#0c0c0c;color:#d4d4d8;font-family:Satoshi,"General Sans",Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;display:flex;align-items:center;justify-content:center;padding:24px;background-image:radial-gradient(60rem 40rem at 50% -10%,rgba(201,162,95,.14),transparent 60%)}
main{max-width:40rem;text-align:center;background:rgba(18,18,18,.75);border:1px solid rgba(255,255,255,.07);border-radius:24px;padding:48px 32px}
img{height:40px;width:auto;margin-bottom:32px}
.eyebrow{font-size:.75rem;line-height:1rem;letter-spacing:.2em;text-transform:uppercase;font-weight:700;color:#e8c896;margin-bottom:16px}
h1{color:#fff;font-size:clamp(2rem,5vw,3.25rem);line-height:1.05;letter-spacing:-.025em;font-weight:800;margin-bottom:20px}
h1 span{background:linear-gradient(135deg,#b8894f,#e8c896);-webkit-background-clip:text;background-clip:text;color:transparent}
p{font-size:1.0625rem;line-height:1.7;color:#9a9a9a;margin-bottom:32px}
a{display:inline-block;border:1px solid #c9a25f;color:#c9a25f;border-radius:999px;padding:12px 24px;font-size:.8125rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;text-decoration:none}
a:hover,a:focus-visible{background:rgba(201,162,95,.1);box-shadow:0 0 20px rgba(201,162,95,.3)}
a:focus-visible{outline:2px solid #e8c896;outline-offset:3px}
</style>
</head>
<body>
<main>
<img src="/images/techhub-wordmark-full.webp" alt="${m.wordmarkAlt}" width="169" height="40">
<div class="eyebrow">${m.eyebrow}</div>
<h1>${headingWithAccent(m.heading)}</h1>
<p>${m.body}</p>
<a href="https://exposition.lk" rel="noopener">${m.cta}</a>
</main>
</body>
</html>`;
}

/** Gold gradient on the last phrase after the comma, as on Exposition's headings. */
function headingWithAccent(heading: string): string {
  const i = heading.lastIndexOf(", ");
  return i < 0 ? heading : `${heading.slice(0, i + 2)}<span>${heading.slice(i + 2)}</span>`;
}
