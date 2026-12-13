import type { Metadata } from "next";
import { messages } from "@/lib/messages/en";
import { SafeMarkdown } from "@/lib/safe-markdown";

const m = messages.legal;

export const metadata: Metadata = {
  title: m.guidelinesTitle,
  description: messages.brand.tagline,
};

// FR-LEGAL-1: static page, no DB read - safe to prerender once at build time.
export default function GuidelinesPage() {
  return (
    <article className="legal-page card flex flex-col gap-4">
      <h1 className="text-3xl font-bold text-fg">{m.guidelinesTitle}</h1>
      <SafeMarkdown content={m.guidelinesMd} />
    </article>
  );
}
