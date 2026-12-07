import type { MetadataRoute } from "next";
import { PROD_ORIGIN } from "@/lib/robots-headers";

/**
 * FR-SEO-6: every public route is crawlable; private and non-content routes are not. Non-prod
 * builds are kept out of the index by `X-Robots-Tag: noindex` (src/lib/robots-headers.ts), which
 * crawlers can only see if robots.txt doesn't block them, so this file is the same everywhere.
 * `/search` stays disallowed (FR-SEO-6): its filter combinations are unbounded, and the landing
 * pages it links to are the crawlable versions. Its pages also send noindex (FR-DISC-6).
 */
export const DISALLOWED_PATHS = ["/admin", "/me", "/submit", "/api", "/search"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: DISALLOWED_PATHS }],
    sitemap: `${PROD_ORIGIN}/sitemap.xml`,
  };
}
