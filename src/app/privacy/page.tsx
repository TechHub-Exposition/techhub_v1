import type { Metadata } from "next";
import { messages } from "@/lib/messages/en";
import { SafeMarkdown } from "@/lib/safe-markdown";

const m = messages.legal;

export const metadata: Metadata = {
  title: m.privacyTitle,
  description: messages.brand.tagline,
};

// FR-LEGAL-1, NFR-PRIV-4: static page, no DB read - safe to prerender once at build time.
export default function PrivacyPage() {
  return (
    <article className="legal-page card flex flex-col gap-4">
      <h1 className="text-3xl font-bold text-fg">{m.privacyTitle}</h1>
      <SafeMarkdown content={m.privacyMd} />
    </article>
  );
}
