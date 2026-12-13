import Link from "next/link";
import Image from "next/image";
import { messages } from "@/lib/messages/en";
import { BrowseLinks, getUpcomingFeed, UpcomingFeed } from "@/modules/events";
import { LoginRequiredLink } from "@/modules/identity";
import { InstitutionFeedSection } from "@/modules/institutions";
import { HomeShowcase } from "./home-showcase";
import "./home.css";
import "./home-showcase.css";

export async function HomeContent({ feed }: { feed?: Parameters<typeof UpcomingFeed>[0] }) {
  const renderedAt = new Date().toISOString();
  const initialPage = feed ? undefined : await getUpcomingFeed();

  return (
    <div className="discovery home-discovery">
      <HomeShowcase>
        <div className="home-intro">
          <h1 id="home-title">
            <span className="home-wordmark"><Image src="/images/techhub-wordmark-full.webp" alt="" width={1200} height={294} preload /><span className="sr-only">{messages.home.wordmarkTech}{messages.home.wordmarkHub}</span></span>{" "}
            <span>{messages.home.titlePlace}</span>
          </h1>
          <p>{messages.home.introduction}</p>
          <div className="home-actions">
            <a href="#upcoming" className="home-hero-search"><span>{messages.home.explore}</span></a>
            <LoginRequiredLink href="/submit" className="btn-solid">{messages.nav.submit}</LoginRequiredLink>
          </div>
        </div>
      </HomeShowcase>
      <InstitutionFeedSection />
      <UpcomingFeed {...feed} initialPage={initialPage} />

      {/* FR-SEO-13: every indexable type hub plus the top cities and topics, one click from home */}
      <BrowseLinks home />

      <section className="home-close" aria-labelledby="home-submit">
        <div>
          <h2 id="home-submit">{messages.home.hostingHeading}</h2>
          <p>{messages.home.submitPrompt}</p>
        </div>
        <div className="home-actions">
          <LoginRequiredLink href="/submit" className="btn-solid">{messages.nav.submit}</LoginRequiredLink>
          <Link href="/guidelines" className="home-secondary">{messages.legal.footerGuidelines}</Link>
        </div>
      </section>

      <p hidden data-testid="rendered-at">
        {messages.home.renderedAt} {renderedAt}
      </p>
    </div>
  );
}
