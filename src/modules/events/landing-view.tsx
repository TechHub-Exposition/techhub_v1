import { OG_SIZE, socialMetadata, stripMarkdown, truncateAtWord } from "@/lib/seo-meta";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { canonicalUrl } from "@/lib/canonical";
import { publicEnv } from "@/lib/env";
import { buildBreadcrumbJsonLd, serializeJsonLd } from "@/lib/json-ld";
import { messages } from "@/lib/messages/en";
import { SafeMarkdown } from "@/lib/safe-markdown";
import { VerifiedBadge } from "@/lib/verified-badge";
import { CardArrow } from "./card-arrow";
import { AddedByTechhubBadge } from "@/lib/added-by-techhub-badge";
import { EventCover, coverUrlFor } from "./event-cover";
import { formatEventDate } from "./format";
import { ogImageForType } from "./paths";
import type { LandingFilter } from "./landing";
import {
  getHubLinks,
  getLandingPage,
  type LandingEvent,
  type LandingLink,
  type LandingPageData,
} from "./landing-queries";

/** The page, or a 404 for a facet value that isn't in the admin-managed lists (FR-SEO-8). */
export async function loadLandingPage(filter: LandingFilter | null): Promise<LandingPageData> {
  const data = filter ? await getLandingPage(filter) : null;
  if (!data) notFound();
  return data;
}

/**
 * FR-SEO-9: self-referencing canonical (or the broader page it duplicates), and `noindex, follow`
 * below the thin-page thresholds.
 */
export async function landingMetadata(filter: LandingFilter | null): Promise<Metadata> {
  const data = filter ? await getLandingPage(filter) : null;
  if (!data) return { robots: { index: false, follow: false } };
  // FR-SEO-2: the admin intro when there is one, else the templated facts.
  const description = truncateAtWord(data.introMd ? stripMarkdown(data.introMd) : data.introFacts);
  const image = ogImageForType(data.ogParams.type);
  return {
    title: { absolute: data.metaTitle },
    description,
    ...socialMetadata({ title: data.metaTitle, description, path: data.canonicalPath, image, imageSize: OG_SIZE, imageAlt: data.h1 }),
    alternates: { canonical: canonicalUrl(data.canonicalPath) },
    robots: data.indexable ? { index: true, follow: true } : { index: false, follow: true },
  };
}

/** Each event as its own card: its cover or typographic poster, then title, date, place and host. */
function EventRows({ events }: { events: LandingEvent[] }) {
  const storageUrl = publicEnv().NEXT_PUBLIC_SUPABASE_URL;
  const modes = messages.search.modes as Record<string, string>;
  return (
    <ul className="landing-rows landing-cards mt-4">
      {events.map((e) => {
        const coverUrl = coverUrlFor(storageUrl, e.coverPath);
        const place = [e.mode && e.mode !== "in_person" ? modes[e.mode] : null, e.cityName].filter(Boolean).join(" · ");
        return (
          <li key={e.slug} className="landing-card">
            <Link href={`/e/${e.slug}`} prefetch={false} tabIndex={-1} aria-hidden="true" className="landing-card-media">
              {coverUrl && <EventCover coverUrl={coverUrl} type={e.type} width={480} height={300} className="landing-card-backdrop" />}
              <EventCover coverUrl={coverUrl} type={e.type} width={480} height={300} className="landing-card-cover" title={e.title} typeName={e.typeName} startsAt={e.startsAt} />
              <CardArrow />
            </Link>
            <div className="landing-card-body">
              <h3 className="landing-card-title">
                <Link href={`/e/${e.slug}`} prefetch={false}>{e.title}</Link>
              </h3>
              <p className="landing-card-when">{formatEventDate(e.startsAt)}</p>
              {place ? <p className="landing-card-place">{place}</p> : null}
              {e.hostName ? (
                <p className="landing-card-host">
                  <span>{e.hostName}</span>
                  <VerifiedBadge verified={e.hostVerified} />
                  <AddedByTechhubBadge added={e.addedByTechhub} />
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function LinkList({ links }: { links: LandingLink[] }) {
  return (
    <ul className="landing-links mt-2 flex flex-wrap gap-2">
      {links.map((l) => (
        <li key={l.path}>
          <Link href={l.path} className="rounded-md bg-surface-2 px-2.5 py-1 text-xs text-fg-muted hover:text-fg">
            {l.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** FR-SEO-13: links to every indexable type hub and the busiest cities and topics. */
export async function BrowseLinks({ home = false }: { home?: boolean } = {}) {
  const hubs = await getHubLinks();
  const L = messages.landing;
  const groups = [
    { heading: L.browseTypes, links: hubs.types },
    { heading: L.browseCities, links: hubs.cities },
    { heading: L.browseTopics, links: hubs.topics },
  ].filter((g) => g.links.length > 0);
  if (groups.length === 0) return null;
  return (
    <nav aria-label={L.browseHeading} className={home ? "home-browse" : "card flex flex-col gap-4"}>
      <h2 className="text-lg font-semibold text-fg">{L.browseHeading}</h2>
      {groups.map((g) => (
        <div key={g.heading}>
          <h3 className="text-xs uppercase tracking-wide text-fg-muted">{g.heading}</h3>
          <LinkList links={g.links} />
        </div>
      ))}
    </nav>
  );
}

export function LandingView({ data }: { data: LandingPageData }) {
  const L = messages.landing;
  const siteUrl = publicEnv().NEXT_PUBLIC_SITE_URL;
  const breadcrumbLd = buildBreadcrumbJsonLd(
    data.breadcrumbs.map((c) => ({ name: c.name, url: c.path ? `${siteUrl}${c.path === "/" ? "/" : c.path}` : `${siteUrl}${data.path}` })),
  );

  return (
    <article className="landing flex flex-col gap-6">
      {/* FR-SEO-12: BreadcrumbList; the last crumb is the page itself. */}
      <script type="application/ld+json">{serializeJsonLd(breadcrumbLd)}</script>
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
        {data.breadcrumbs.map((c, i) => (
          <span key={`${c.name}-${i}`} className="flex items-center gap-2">
            {i > 0 ? <span aria-hidden="true">›</span> : null}
            {c.path ? (
              <Link href={c.path} className="hover:text-fg">
                {c.name}
              </Link>
            ) : (
              <span className="text-fg">{c.name}</span>
            )}
          </span>
        ))}
      </nav>

      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-bold text-fg sm:text-4xl">{data.h1}</h1>
        {data.introMd ? <SafeMarkdown content={data.introMd} /> : <p className="text-fg-muted">{data.introFacts}</p>}
      </header>

      <section className="card">
        <h2 className="text-xl font-bold text-fg">{L.upcomingHeading}</h2>
        {data.upcoming.length === 0 ? (
          <p className="mt-2 text-fg-muted">{L.noUpcoming}</p>
        ) : (
          <EventRows events={data.upcoming} />
        )}
      </section>

      <section className="card">
        <h2 className="text-xl font-bold text-fg">{L.pastHeading}</h2>
        {data.past.length === 0 ? <p className="mt-2 text-fg-muted">{L.noPast}</p> : <EventRows events={data.past} />}
      </section>

      {data.related.length > 0 ? (
        <nav aria-label={L.relatedHeading} className="card flex flex-col gap-4">
          {data.related.map((g) => (
            <div key={g.heading}>
              <h2 className="text-sm font-semibold text-fg">{g.heading}</h2>
              <LinkList links={g.links} />
            </div>
          ))}
        </nav>
      ) : null}

      <BrowseLinks />
    </article>
  );
}
