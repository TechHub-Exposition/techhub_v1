import { canonicalUrl } from "@/lib/canonical";
import { eventPath } from "./paths";

export type EventShareLinks = {
  url: string;
  whatsapp: string;
  linkedin: string;
  x: string;
};

/** Canonical event URL with no tracking parameters (FR-SHARE-2). */
export function eventCanonicalUrl(slug: string): string {
  return canonicalUrl(eventPath(slug));
}

/** Builds WhatsApp, LinkedIn, and X share links encoding the canonical event URL (FR-SHARE-1, FR-SHARE-2). */
export function buildEventShareLinks(title: string, url: string): EventShareLinks {
  const whatsappParams = new URLSearchParams({ text: `${title} ${url}` });
  const linkedinParams = new URLSearchParams({ url });
  const xParams = new URLSearchParams({ text: title, url });
  return {
    url,
    whatsapp: `https://wa.me/?${whatsappParams}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?${linkedinParams}`,
    x: `https://x.com/intent/tweet?${xParams}`,
  };
}
