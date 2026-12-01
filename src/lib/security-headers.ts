/**
 * Baseline security headers for every route (SEC-9).
 *
 * T1 ships CSP as Report-Only with a host allowlist, because cached public pages cannot carry a
 * per-request nonce (it would force dynamic rendering and break the Workers CPU budget).
 * Dynamic routes (/submit, /me/*, /admin/*, /auth/*) get a nonce-based policy later; tracked in
 * CLAUDE.md. Switch to the enforcing header before T1.5.
 */
export function securityHeaders(): { key: string; value: string }[] {
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const turnstile = "https://challenges.cloudflare.com";

  const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' ${turnstile}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: ${supabase} https://lh3.googleusercontent.com https://media.licdn.com`,
    "font-src 'self'",
    `connect-src 'self' ${supabase} ${turnstile}`,
    `frame-src ${turnstile}`,
    "object-src 'none'",
    "base-uri 'self'",
    // The login Server Action redirects to Supabase Auth; form-action also governs that redirect.
    `form-action 'self' ${supabase}`,
    "frame-ancestors 'none'",
  ]
    .join("; ")
    .replace(/\s+/g, " ");

  return [
    { key: "Content-Security-Policy-Report-Only", value: csp },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ];
}
