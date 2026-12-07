import type { Metadata } from "next";
import Link from "next/link";
import { canonicalUrl } from "@/lib/canonical";
import { messages } from "@/lib/messages/en";
import { VerifiedBadge } from "@/lib/verified-badge";
import { BrowseLinks, listUpcomingEvents } from "@/modules/events";
import { InstitutionFeedSection } from "@/modules/institutions";

// ISR (NFR-PERF-3): rendered once, stored in the KV incremental cache, refreshed in the background
// at most hourly (SRS §4 time-based staleness; KV Free has 1k writes/day) or on demand via
// revalidatePath("/") within NFR-SEO-3's 5 minutes. This page must never read cookies
// or the session; logged-in UI hydrates on the client (<AuthStatus/> in the layout).
export const revalidate = 3600;

export const metadata: Metadata = { alternates: { canonical: canonicalUrl("/") } };

export default async function HomePage() {
  const events = await listUpcomingEvents();
  const renderedAt = new Date().toISOString();

  return (
    <section className="flex flex-col gap-8">
      <div>
        <p className="eyebrow">{messages.brand.parent}</p>
        <h1 className="mt-3 text-4xl font-bold text-fg sm:text-6xl">
          <span className="text-gold-gradient">{messages.brand.tagline}</span>
        </h1>
      </div>

      <InstitutionFeedSection />

      <div className="card">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-bold text-fg">{messages.home.upcoming}</h2>
          <Link href="/search" prefetch={false} className="text-sm font-medium text-gold-200 underline">
            {messages.search.heading}
          </Link>
        </div>
        {events.length === 0 ? (
          <p className="mt-2 text-fg-muted">{messages.home.empty}</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-2">
            {events.map((e) => (
              <li key={e.slug} className="flex items-center justify-between gap-3">
                <Link href={`/e/${e.slug}`} className="font-medium text-fg hover:text-gold-200">
                  {e.title}
                </Link>
                {e.hostName ? (
                  <span className="inline-flex items-center gap-1.5 text-sm text-fg-muted">
                    <span>{e.hostName}</span>
                    <VerifiedBadge verified={e.hostVerified} />
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* FR-SEO-13: every indexable type hub plus the top cities and topics, one click from home */}
      <BrowseLinks />

      <p className="meta-mono" data-testid="rendered-at">
        {messages.home.renderedAt} {renderedAt}
      </p>
    </section>
  );
}
