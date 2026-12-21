import Script from "next/script";

/**
 * Cloudflare Web Analytics beacon (FR-ADM-11, NFR-PRIV-3 amended in SRS v0.8.17): cookieless,
 * no personal data, page views only. Rendered only when the build has
 * NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN, which only the production release sets
 * (.github/workflows/release.yml), so dev, previews and local builds send nothing.
 *
 * Loaded through next/script (afterInteractive): Next's own nonced runtime inserts it, so it is
 * allowed by 'strict-dynamic' on the nonce CSP and by the host allowlist on cached pages.
 */
export function WebAnalyticsBeacon() {
  const token = process.env.NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN;
  if (!token) return null;
  return (
    <Script
      src="https://static.cloudflareinsights.com/beacon.min.js"
      strategy="afterInteractive"
      data-cf-beacon={JSON.stringify({ token, spa: true })}
    />
  );
}
