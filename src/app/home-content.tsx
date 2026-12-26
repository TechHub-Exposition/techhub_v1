import Link from "next/link";
import { messages } from "@/lib/messages/en";
import { BrowseLinks, HomeSocialFeed, UpcomingFeed } from "@/modules/events";
import { LoginRequiredLink } from "@/modules/identity";
import { InstitutionFeedSection } from "@/modules/institutions";
import { PagesToFollow } from "@/modules/pages";
import { ExpositionCard } from "./exposition-card";
import "./home.css";

/**
 * `/` is the social feed: tabs, upcoming events as posts, and a side column (the intro and hero
 * live on /about). `/feed` and `/search` pass `feed` and get the filterable grid instead.
 */
export async function HomeContent({ feed }: { feed?: Parameters<typeof UpcomingFeed>[0] }) {
  const renderedAt = new Date().toISOString();

  return (
    <div className="discovery home-discovery">
      {feed ? (
        <UpcomingFeed {...feed} />
      ) : (
        <>
          <HomeSocialFeed
            top={<InstitutionFeedSection />}
            aside={
              <>
                <PagesToFollow />
                <ExpositionCard />
                <section className="home-panel home-panel-about" aria-labelledby="home-about-heading">
                  <h2 id="home-about-heading"><Link href="/about">{messages.home.whatIsTechhub}</Link></h2>
                  <p>{messages.home.introStrip}</p>
                </section>
              </>
            }
          />
        </>
      )}

      {/* FR-SEO-13: every indexable type hub plus the top cities and topics, one click from home */}
      <BrowseLinks home />

      {/* `/` already has the submit prompt in its feed, and the footer repeats the link everywhere. */}
      {feed && <section className="home-close" aria-labelledby="home-submit">
        <div>
          <h2 id="home-submit">{messages.home.hostingHeading}</h2>
          <p>{messages.home.submitPrompt}</p>
        </div>
        <div className="home-actions">
          <LoginRequiredLink href="/submit" className="btn-solid">{messages.nav.submit}</LoginRequiredLink>
          <Link href="/guidelines" className="home-secondary">{messages.legal.footerGuidelines}</Link>
        </div>
      </section>}

      <p hidden data-testid="rendered-at">
        {messages.home.renderedAt} {renderedAt}
      </p>
    </div>
  );
}
