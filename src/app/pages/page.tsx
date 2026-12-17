import type { Metadata } from "next";
import Link from "next/link";
import { avatarInitials } from "@/lib/avatar";
import { canonicalUrl } from "@/lib/canonical";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { VerifiedBadge } from "@/lib/verified-badge";
import { FollowButton, listApprovedPages, listFollowedPageIds, PAGE_TYPES } from "@/modules/pages";
import "./pages.css";

const p = messages.pages;

/** Card band tones, taken in turn so neighbouring cards never share one. */
const HOST_TONES = ["gold", "ink", "champagne", "bronze", "cream"] as const;

/** The host's mark: its logo, or its initials. Decorative; the name sits beside it. */
function HostMark({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  return (
    <span className="host-mark" aria-hidden="true">
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- images.unoptimized; decorative
        <img src={logoUrl} alt="" width={64} height={64} loading="lazy" />
      ) : (
        <span className="host-mark-initials">{avatarInitials(name)}</span>
      )}
    </span>
  );
}

type PagesSearchParams = Promise<{ type?: string; city?: string; tab?: string }>;

/** Directory URL with the current filters; unset values drop out. */
function pagesHref(params: { type?: string; city?: string; tab?: string }): string {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]).toString();
  return query ? `/pages?${query}` : "/pages";
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: PagesSearchParams;
}): Promise<Metadata> {
  const { type = "", city = "", tab = "" } = await searchParams;
  const hasFilters = Boolean(type || city || tab);
  return {
    title: p.directoryHeading,
    description: p.directoryIntro,
    ...(hasFilters
      ? { robots: { index: false, follow: true } }
      : { alternates: { canonical: canonicalUrl("/pages") } }),
  };
}

export default async function PagesDirectoryPage({
  searchParams,
}: {
  searchParams: PagesSearchParams;
}) {
  const { type = "", city = "", tab: tabParam = "" } = await searchParams;
  const tab = tabParam === "following" ? "following" : "";
  const [{ pages: allPages, cities }, followedIds] = await Promise.all([
    listApprovedPages({
      type: type || undefined,
      city: city || undefined,
    }),
    listFollowedPageIds(),
  ]);
  const followedSet = followedIds ? new Set(followedIds) : null;
  const pages = tab === "following" ? allPages.filter((page) => followedSet?.has(page.id)) : allPages;
  const storageUrl = publicEnv().NEXT_PUBLIC_SUPABASE_URL;
  const storagePublicUrl = (path: string) => `${storageUrl}/storage/v1/object/public/${path}`;
  const tabs = [
    { label: p.tabDiscover, href: pagesHref({ type, city }), current: tab === "" },
    { label: p.tabFollowing, href: pagesHref({ type, city, tab: "following" }), current: tab === "following" },
  ];

  return (
    <div className="wrap pages-dir">
      <header className="pages-dir-head">
        <div>
          <h1>{p.directoryHeading}</h1>
          <p>{p.directoryIntro}</p>
        </div>
        <Link href="/me/pages" prefetch={false} className="pages-dir-manage">{p.tabManaged}</Link>
      </header>

      <nav className="pages-dir-tabs" aria-label={p.tabsLabel}>
        {tabs.map((t) => (
          <Link key={t.label} href={t.href} prefetch={false} className="pages-dir-tab" aria-current={t.current ? "page" : undefined}>{t.label}</Link>
        ))}
      </nav>

      <div className="pages-dir-filters">
        <nav className="pages-dir-chips" aria-label={p.filterType}>
          <Link href={pagesHref({ city, tab })} prefetch={false} className="pages-dir-chip" aria-current={type === "" ? "page" : undefined}>{p.allTypes}</Link>
          {PAGE_TYPES.map((t) => (
            <Link key={t} href={pagesHref({ type: t, city, tab })} prefetch={false} className="pages-dir-chip" aria-current={type === t ? "page" : undefined}>{p.types[t] ?? t}</Link>
          ))}
        </nav>
        <form action="/pages" method="get" className="pages-dir-city">
          {type && <input type="hidden" name="type" value={type} />}
          {tab && <input type="hidden" name="tab" value={tab} />}
          <label>
            <span className="sr-only">{p.filterCity}</span>
            <select name="city" defaultValue={city} className="input">
              <option value="">{p.anyCity}</option>
              {cities.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="pages-dir-city-go">{p.filterSubmit}</button>
        </form>
      </div>

      {tab === "following" && followedSet === null ? (
        <p className="pages-dir-empty">{p.followingLogin} <Link href={`/login?next=${encodeURIComponent("/pages?tab=following")}`}>{messages.auth.signIn}</Link></p>
      ) : pages.length === 0 ? (
        <p className="pages-dir-empty">
          {tab === "following" ? p.followingEmpty : p.empty}{" "}
          {(type || city) && <Link href={pagesHref({ tab })} prefetch={false}>{p.clearFilters}</Link>}
        </p>
      ) : (
        <div className="pages-dir-grid">
          {pages.map((page, index) => (
            <article key={page.id} className="page-card" data-tone={HOST_TONES[index % HOST_TONES.length]} data-type={page.type}>
              <div className="page-card-banner" aria-hidden="true">
                <span className="host-mark-motif" />
                {/* eslint-disable-next-line @next/next/no-img-element -- images.unoptimized; decorative */}
                {page.bannerPath && <img src={storagePublicUrl(page.bannerPath)} alt="" width={600} height={150} loading="lazy" />}
              </div>
              <div className="page-card-body">
                <Link href={`/p/${page.handle}`} prefetch={false} tabIndex={-1} aria-hidden="true" className="page-card-logo">
                  <HostMark name={page.name} logoUrl={page.logoPath ? storagePublicUrl(page.logoPath) : null} />
                </Link>
                <h2 className="page-card-name">
                  <Link href={`/p/${page.handle}`} prefetch={false}>{page.name}</Link>
                  <VerifiedBadge verified={page.verified} />
                </h2>
                <p className="page-card-meta">{[p.types[page.type] ?? page.type, page.cityName].filter(Boolean).join(" · ")}</p>
                <p className="page-card-bio">{page.description}</p>
                {page.upcoming > 0 && <p className="page-card-upcoming">{p.upcomingCount(page.upcoming)}</p>}
                <div className="page-card-follow">
                  <FollowButton
                    pageId={page.id}
                    initialCount={page.followers}
                    initialLoggedIn={followedSet !== null}
                    initialFollowing={followedSet?.has(page.id) ?? false}
                  />
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
