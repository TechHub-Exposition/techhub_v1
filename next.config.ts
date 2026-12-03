import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import { baseSecurityHeaders, buildStaticCsp } from "./src/lib/security-headers";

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

  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },

  async headers() {
    return [
      { source: "/:path*", headers: baseSecurityHeaders() },
      {
        // Dynamic session routes receive a per-request nonce CSP from middleware; exclude them
        // here so there are no duplicate or conflicting CSP headers.
        source: "/((?!me(?:/|$)|submit(?:/|$)|admin(?:/|$)|auth(?:/|$)).*)",
        headers: [{ key: "Content-Security-Policy-Report-Only", value: buildStaticCsp() }],
      },
    ];
  },
};

export default nextConfig;

// Lets `next dev` read Cloudflare bindings via getCloudflareContext().
initOpenNextCloudflareForDev();
