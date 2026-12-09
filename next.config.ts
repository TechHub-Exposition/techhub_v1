import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import { robotsHeaders } from "./src/lib/robots-headers";
import { baseSecurityHeaders, buildStaticCsp } from "./src/lib/security-headers";

// Every path except the nonce-CSP session routes in src/middleware.ts's matcher (/e/* is in the
// matcher but is ISR, so it stays here).
const STATIC_CSP_SOURCE = "/((?!me(?:/|$)|submit(?:/|$)|admin(?:/|$)|auth(?:/|$)).*)";

const nextConfig: NextConfig = {
  // Cache Components ("use cache") is NOT enabled: @opennextjs/cloudflare 1.20 warns that it is
  // not fully supported on Cloudflare yet. Public pages use classic ISR (`export const revalidate`)
  // plus revalidatePath/revalidateTag. See docs/decisions/0001-opennext-spike.md.
  cacheComponents: false,

  // NFR-COST-2: image optimisation on Workers needs paid Cloudflare Images.
  images: { unoptimized: true },

  // Threat model 2.2: don't ship public source maps.
  productionBrowserSourceMaps: false,
  poweredByHeader: false,

  // FR-SEO-7: trailing-slash URLs must 301 (Next's built-in redirect is a 308). src/middleware.ts
  // does it for the public routes.
  skipTrailingSlashRedirect: true,

  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },

  // FR-SEO-14: the IndexNow ownership file lives at /{key}.txt; the route only answers for the
  // configured INDEXNOW_KEY. Keys are 8-128 chars, so robots.txt and the sitemaps never match.
  async rewrites() {
    return [{ source: "/:key([A-Za-z0-9-]{8,128}).txt", destination: "/indexnow/:key" },
            // FR-SEO-5: the sitemap index is served by the same route as the child sitemaps.
            { source: "/sitemap.xml", destination: "/sitemaps/index.xml" },
          ];
  },

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [...baseSecurityHeaders(), ...robotsHeaders(process.env.NEXT_PUBLIC_SITE_URL)],
      },
      {
        // Routes in the middleware matcher (except /e/*, which is ISR) get a per-request nonce CSP
        // from middleware; exclude them here so each response carries exactly one CSP header.
        // Keep in sync with src/middleware.ts; e2e/security-headers.spec.ts checks both.
        source: STATIC_CSP_SOURCE,
        headers: [{ key: "Content-Security-Policy-Report-Only", value: buildStaticCsp() }],
      },
    ];
  },
};

export default nextConfig;

// Lets `next dev` read Cloudflare bindings via getCloudflareContext().
initOpenNextCloudflareForDev();
