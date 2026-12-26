import { canonicalUrl } from "@/lib/canonical";
import { messages } from "@/lib/messages/en";

export type ListingKind = "event" | "page";
export type ListingSnippet = { id: "html" | "markdown" | "text"; code: string };

const escapeAttribute = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * FR-SEO-13: "Listed on Techhub" link in the three formats organizers paste elsewhere. Always the
 * production origin. No image, script or tracking, so it needs no hosting and gives the link real
 * anchor text. The slug is encoded and escaped because this ends up in other people's sites.
 */
export function listingSnippets(kind: ListingKind, slug: string): ListingSnippet[] {
  const url = canonicalUrl(`/${kind === "event" ? "e" : "p"}/${encodeURIComponent(slug)}`);
  const m = messages.listingSnippet;
  const style =
    "display:inline-block;padding:8px 14px;border:1px solid #c9a25f;border-radius:8px;background:#0c0c0c;color:#c9a25f;font:600 14px/1.2 system-ui,sans-serif;text-decoration:none";
  return [
    { id: "html", code: `<a href="${escapeAttribute(url)}" style="${style}">${m.badge}</a>` },
    { id: "markdown", code: `[${m.badge}](${url})` },
    { id: "text", code: `${m.plain[kind]} ${url}` },
  ];
}
