import { CSP_REPORT_PATH } from "./csp-report";
import { THEME_INIT_SCRIPT_HASH } from "./theme";

const CSP_REPORT_GROUP = "csp";

/**
 * Baseline security headers for every route (SEC-9).
 *
 * T1 ships CSP as Report-Only: cached public pages use a host allowlist (no per-request nonce,
 * which would force dynamic rendering and break the Workers CPU budget), while dynamic routes
 * (/submit, /me/*, /admin/*, /auth/*) use a per-request nonce from middleware. Switch to the
 * enforcing header before T1.5.
 */
function buildCsp(scriptSrc: string): string {
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const turnstile = "https://challenges.cloudflare.com";
  // Cloudflare Web Analytics (FR-ADM-14): beacon script, and the endpoint it posts page views to.
  const beaconScript = "https://static.cloudflareinsights.com";
  const beaconReport = "https://cloudflareinsights.com";

  return [
    "default-src 'self'",
    `${scriptSrc} ${beaconScript}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: ${supabase} https://lh3.googleusercontent.com https://media.licdn.com`,
    "font-src 'self'",
    `connect-src 'self' ${supabase} ${turnstile} ${beaconReport}`,
    `frame-src ${turnstile}`,
    "object-src 'none'",
    "base-uri 'self'",
    // The login Server Action redirects to Supabase Auth; form-action also governs that redirect.
    `form-action 'self' ${supabase}`,
    "frame-ancestors 'none'",
    // Browsers with the Reporting API use report-to (see Reporting-Endpoints below); others report-uri.
    `report-uri ${CSP_REPORT_PATH}`,
    `report-to ${CSP_REPORT_GROUP}`,
  ]
    .join("; ")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildStaticCsp(): string {
  return buildCsp("script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://challenges.cloudflare.com");
}

/**
 * Nonce policy for the session routes (set by src/middleware.ts). With 'strict-dynamic', CSP3
 * browsers ignore 'self' and the host allowlist, Turnstile's host included; they stay only as a
 * fallback for CSP2 browsers. The theme script in <head> is allowed by its hash: the layout is shared
 * with cached pages, so it can't carry a nonce. So Turnstile on /submit must load through `next/script` (which gets
 * the nonce) or from a nonced script: a plain <script src> reports violations now and breaks once
 * CSP is enforced at T1.5.
 */
export function buildDynamicCsp(nonce: string): string {
  return buildCsp(`script-src 'self' 'nonce-${nonce}' '${THEME_INIT_SCRIPT_HASH}' 'strict-dynamic' 'wasm-unsafe-eval' https://challenges.cloudflare.com`);
}

export function baseSecurityHeaders(): { key: string; value: string }[] {
  return [
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    { key: "Reporting-Endpoints", value: `${CSP_REPORT_GROUP}="${CSP_REPORT_PATH}"` },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ];
}
