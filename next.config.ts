import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import { robotsHeaders } from "./src/lib/robots-headers";
import { securityHeaders } from "./src/lib/security-headers";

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
      {
        source: "/:path*",
        headers: [...securityHeaders(), ...robotsHeaders(process.env.NEXT_PUBLIC_SITE_URL)],
      },
    ];
  },
};

export default nextConfig;

// Lets `next dev` read Cloudflare bindings via getCloudflareContext().
initOpenNextCloudflareForDev();
