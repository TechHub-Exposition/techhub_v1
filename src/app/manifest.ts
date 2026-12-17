import type { MetadataRoute } from "next";
import { messages } from "@/lib/messages/en";

// Web app manifest: makes Techhub installable from the browser (src/app/install-prompt.tsx).
// Static at build time; colours match the dark theme's --color-bg.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: `${messages.brand.name} ${messages.brand.parent}`,
    short_name: messages.brand.name,
    description: messages.brand.tagline,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0c0c0c",
    theme_color: "#0c0c0c",
    categories: ["events", "education", "social"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}
