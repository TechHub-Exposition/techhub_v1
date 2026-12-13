import type { Metadata } from "next";
import Link from "next/link";
import { Avatar } from "@/lib/avatar";
import { canonicalUrl } from "@/lib/canonical";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { VerifiedBadge } from "@/lib/verified-badge";
import { FollowButton, listApprovedPages, listFollowedPageIds, PAGE_TYPES } from "@/modules/pages";

const p = messages.pages;

type PagesSearchParams = Promise<{ type?: string; city?: string }>;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: PagesSearchParams;
}): Promise<Metadata> {
  const { type = "", city = "" } = await searchParams;
  const hasFilters = Boolean(type || city);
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
  const { type = "", city = "" } = await searchParams;
  const [{ pages, cities }, followedIds] = await Promise.all([
    listApprovedPages({
      type: type || undefined,
      city: city || undefined,
    }),
    listFollowedPageIds(),
  ]);
  const followedSet = followedIds ? new Set(followedIds) : null;
  const storageUrl = publicEnv().NEXT_PUBLIC_SUPABASE_URL;

  return (
    <div className="wrap flex flex-col gap-6 py-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold text-fg">{p.directoryHeading}</h1>
        <p className="text-fg-muted">{p.directoryIntro}</p>
      </header>

      <form action="/pages" method="get" className="card flex flex-wrap items-end gap-4">
        <label className="flex min-w-44 flex-col gap-1.5 text-sm">
          {p.filterType}
          <select name="type" defaultValue={type} className="input">
            <option value="">{p.filterAny}</option>
            {PAGE_TYPES.map((t) => (
              <option key={t} value={t}>
                {p.types[t] ?? t}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-44 flex-col gap-1.5 text-sm">
          {p.filterCity}
          <select name="city" defaultValue={city} className="input">
            <option value="">{p.filterAny}</option>
            {cities.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex gap-2">
          <button type="submit" className="btn-solid">
            {p.filterSubmit}
          </button>
          {(type || city) && (
            <Link href="/pages" prefetch={false} className="btn-secondary">
              {p.clearFilters}
            </Link>
          )}
        </div>
      </form>

      {pages.length === 0 ? (
        <div className="card">
          <p className="text-fg-muted">{p.empty}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {pages.map((page) => (
            <article key={page.id} className="card flex flex-col justify-between gap-4">
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-3">
                  <Link href={`/p/${page.handle}`} prefetch={false} tabIndex={-1} aria-hidden="true">
                    <Avatar src={page.logoPath ? `${storageUrl}/storage/v1/object/public/${page.logoPath}` : null} name={page.name} size={48} />
                  </Link>
                  <div className="flex min-w-0 flex-col">
                    <Link
                      href={`/p/${page.handle}`}
                      prefetch={false}
                      className="flex items-center gap-1.5 text-lg font-semibold text-fg hover:text-gold-200"
                    >
                      {page.name} <VerifiedBadge verified={page.verified} />
                    </Link>
                    <span className="text-xs text-fg-muted">
                      {[p.types[page.type] ?? page.type, page.cityName].filter(Boolean).join(" · ")}
                    </span>
                  </div>
                </div>
                <p className="text-sm text-fg-muted">{page.description}</p>
              </div>
              <FollowButton
                pageId={page.id}
                initialCount={page.followers}
                initialLoggedIn={followedSet !== null}
                initialFollowing={followedSet?.has(page.id) ?? false}
              />
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
