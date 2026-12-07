import type { Metadata } from "next";
import { messages } from "@/lib/messages/en";

const m = messages.legal;

export const metadata: Metadata = {
  title: m.contactTitle,
  description: messages.brand.tagline,
};

/**
 * FR-LEGAL-2: a contact route for takedown requests (including people named in an event's
 * People section who aren't Techhub users) and page ownership claims. Just a mailto: link - the
 * inbox itself is Cloudflare Email Routing, set up outside this repo (docs/setup-accounts.md).
 * SafeMarkdown only allows https:// links (SEC-8), so this mailto goes directly in JSX instead.
 */
export default function ContactPage() {
  return (
    <article className="card flex flex-col gap-4">
      <h1 className="text-3xl font-bold text-fg">{m.contactTitle}</h1>
      <p className="text-sm leading-relaxed text-fg">{m.contactIntro}</p>
      <a href={`mailto:${m.contactEmail}`} className="text-lg font-medium text-gold-400 underline hover:text-gold-200">
        {m.contactEmail}
      </a>
    </article>
  );
}
