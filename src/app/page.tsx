import type { Metadata } from "next";
import Image from "next/image";
import { canonicalUrl } from "@/lib/canonical";
import { messages } from "@/lib/messages/en";
import { BrowseLinks, UpcomingFeed } from "@/modules/events";
import { InstitutionFeedSection } from "@/modules/institutions";

// ISR (NFR-PERF-3): rendered once, stored in the KV incremental cache, refreshed in the background
// at most hourly (SRS §4 time-based staleness; KV Free has 1k writes/day) or on demand via
// revalidatePath("/") within NFR-SEO-3's 5 minutes. This page must never read cookies
// or the session; logged-in UI hydrates on the client (<AuthStatus/> in the layout).
export const revalidate = 3600;

export const metadata: Metadata = { alternates: { canonical: canonicalUrl("/") } };

export default function HomePage() {
  const renderedAt = new Date().toISOString();

  return (
    <>
      <section className="discovery discovery-hero hero wrap" aria-labelledby="discovery-title" data-enter>
        <div className="discovery-intro">
          <span className="discovery-accent" aria-hidden="true" />
          <h1 id="discovery-title">
            {messages.home.titleLead} <span>{messages.home.titlePlace}</span>
          </h1>
          <p className="hero__lead">{messages.home.introduction}</p>
          <a href="#upcoming" className="discovery-cta">
            {messages.home.explore} <span aria-hidden="true">↓</span>
          </a>
        </div>
        <div className="discovery-visual" data-visual>
          <Image
            src="/images/colombo-tech-meetup.webp"
            alt=""
            width={1200}
            height={800}
            sizes="(max-width: 767px) 92vw, (max-width: 1300px) 47vw, 620px"
            preload
            className="discovery-photo"
          />
        </div>
      </section>

      <InstitutionFeedSection />
      <UpcomingFeed showWeekend />

      {/* FR-SEO-13: every indexable type hub plus the top cities and topics, one click from home */}
      <BrowseLinks />

      <p hidden data-testid="rendered-at">
        {messages.home.renderedAt} {renderedAt}
      </p>
    </>
  );
}
