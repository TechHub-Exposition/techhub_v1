"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { messages } from "@/lib/messages/en";

type IconName = "home" | "explore" | "calendar" | "search" | "pages" | "profile" | "faq";

const ICONS: Record<IconName, ReactNode> = {
  home: <><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" /><path d="M9 21v-7h6v7" /></>,
  explore: <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></>,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4M16 3v4M4 10h16" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  pages: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M8 13h8M8 16h5" /></>,
  profile: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>,
  faq: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.8-.9 1.4v.6M12 16.8v.01" /></>,
};

export function NavIcon({ name, className = "app-nav-icon" }: { name: IconName; className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>;
}

// Line icons per event type (24x24); the links go to the crawlable type landing pages (UI spec §3).
const eventTypes = [
  { slug: "meetups", label: messages.nav.eventTypes.meetups, path: "M4 5h16v11H8l-4 3z M8 9h8M8 12h5" },
  { slug: "workshops", label: messages.nav.eventTypes.workshops, path: "M3 7h18v12H3z M8 7V5h8v2 M8 12h8M12 9v6" },
  { slug: "hackathons", label: messages.nav.eventTypes.hackathons, path: "M8 4h8v5a4 4 0 0 1-8 0z M8 6H4v2a4 4 0 0 0 4 4 M16 6h4v2a4 4 0 0 1-4 4 M12 13v4 M8 20h8 M9 17h6" },
  { slug: "conferences", label: messages.nav.eventTypes.conferences, path: "M4 5h16v11H4z M8 20h8 M12 16v4 M8 10h8" },
  { slug: "career-fairs", label: messages.nav.eventTypes.careerFairs, path: "M4 8h16v12H4z M9 8V5h6v3 M4 12h16 M10 12v2h4v-2" },
  { slug: "webinars", label: messages.nav.eventTypes.webinars, path: "M4 5h16v12H4z M9 20h6 M12 17v3 M10 9l5 2.5-5 2.5z" },
  { slug: "networking", label: messages.nav.eventTypes.networking, path: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M2 19a6 6 0 0 1 12 0 M17 11a3 3 0 1 0-1-5.8 M16 14a5 5 0 0 1 6 5" },
  { slug: "exhibitions", label: messages.nav.eventTypes.exhibitions, path: "M4 5h16v14H4z M7 16l4-4 3 3 2-2 3 3 M9 9h.01" },
] as const;

type Section = "home" | "explore" | "calendar" | "search" | "pages" | "profile" | "faq" | "notifications" | null;

function sectionFor(pathname: string): Section {
  if (pathname === "/") return "home";
  if (pathname === "/explore") return "explore";
  if (pathname === "/calendar" || pathname.startsWith("/calendar/")) return "calendar";
  if (pathname === "/search") return "search";
  if (pathname === "/faq") return "faq";
  if (pathname === "/pages" || pathname.startsWith("/p/")) return "pages";
  if (pathname === "/me/notifications") return "notifications";
  if (pathname === "/me" || pathname.startsWith("/me/") || pathname.startsWith("/u/")) return "profile";
  return null;
}

/**
 * Desktop/tablet left rail (UI spec §3): labelled at >= 1024px, icon-only on tablets. Hidden on
 * phones, where the bottom tab bar takes over. The login-gated Profile link is rendered by the
 * layout so it can use identity's login sheet. There is no Submit button: events are posted from a
 * page by its owners and admins (FR-ORG-3).
 */
export function SiteRail({ profile, notifications, homeBadge }: { profile: ReactNode; notifications?: ReactNode; homeBadge?: ReactNode }) {
  const pathname = usePathname();
  const section = sectionFor(pathname);
  const current = (name: Section) => (section === name ? "page" : undefined);
  return (
    <nav className="app-rail" aria-label={messages.nav.main}>
      <Link href="/" className="app-brand" aria-label={`${messages.brand.name} ${messages.brand.parent}`}>
        <span className="app-brand-mark" aria-hidden="true">T<span>H</span></span>
        <span className="hidden lg:flex lg:flex-col lg:items-center lg:gap-1">
          {/* eslint-disable-next-line @next/next/no-img-element -- images.unoptimized; static wordmark */}
          <img src="/images/techhub-wordmark.webp" alt="" width={480} height={114} className="app-brand-logo" />
          <span className="text-center font-mono text-[0.625rem] leading-none uppercase tracking-[0.11em] text-gold-400" aria-hidden="true">{messages.brand.parent}</span>
        </span>
      </Link>
      <Link className="app-rail-link" href="/" aria-current={current("home")} title={messages.nav.home}>
        <NavIcon name="home" /><span className="app-rail-label">{messages.nav.home}</span>{homeBadge}
      </Link>
      <Link className="app-rail-link" href="/explore" prefetch={false} aria-current={current("explore")} title={messages.nav.explore}>
        <NavIcon name="explore" /><span className="app-rail-label">{messages.nav.explore}</span>
      </Link>
      <Link className="app-rail-link" href="/calendar" prefetch={false} aria-current={current("calendar")} title={messages.nav.calendar}>
        <NavIcon name="calendar" /><span className="app-rail-label">{messages.nav.calendar}</span>
      </Link>
      <Link className="app-rail-link" href="/search" prefetch={false} aria-current={current("search")} title={messages.nav.searchShort}>
        <NavIcon name="search" /><span className="app-rail-label">{messages.nav.searchShort}</span>
      </Link>
      <Link className="app-rail-link" href="/pages" prefetch={false} aria-current={current("pages")} title={messages.nav.pages}>
        <NavIcon name="pages" /><span className="app-rail-label">{messages.nav.pages}</span>
      </Link>
      <div className="app-rail-link-slot" data-current={section === "notifications" || undefined}>{notifications}</div>
      <div className="app-rail-link-slot" data-current={section === "profile" || undefined}>{profile}</div>
      <Link className="app-rail-link" href="/faq" prefetch={false} aria-current={current("faq")} title={messages.nav.faq}>
        <NavIcon name="faq" /><span className="app-rail-label">{messages.nav.faq}</span>
      </Link>
      <details className="app-rail-categories" open>
        <summary className="app-rail-heading">{messages.nav.eventTypesHeading}</summary>
      <div className="app-rail-types">
        {eventTypes.map((type) => (
          <Link key={type.slug} className="app-rail-link app-rail-type" href={`/events/${type.slug}`} prefetch={false} aria-current={pathname.startsWith(`/events/${type.slug}`) ? "page" : undefined} title={type.label}>
            <svg className="app-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={type.path} /></svg>
            <span className="app-rail-label">{type.label}</span>
          </Link>
        ))}
      </div>
      </details>
    </nav>
  );
}

/** Phone bottom tab bar (UI spec §3): Home, Explore, Pages, Calendar, Profile. Search is the top bar icon. No Submit tab (FR-ORG-3). */
export function SiteTabBar({ profile }: { profile: ReactNode }) {
  const pathname = usePathname();
  const section = sectionFor(pathname);
  return (
    <nav className="app-tabbar" aria-label={messages.nav.quick}>
      <Link className="app-tab" href="/" aria-current={section === "home" ? "page" : undefined}><NavIcon name="home" /><span>{messages.nav.home}</span></Link>
      <Link className="app-tab" href="/explore" prefetch={false} aria-current={section === "explore" ? "page" : undefined}><NavIcon name="explore" /><span>{messages.nav.explore}</span></Link>
      <Link className="app-tab" href="/pages" prefetch={false} aria-current={section === "pages" ? "page" : undefined}><NavIcon name="pages" /><span>{messages.nav.pages}</span></Link>
      <Link className="app-tab" href="/calendar" prefetch={false} aria-current={section === "calendar" ? "page" : undefined}><NavIcon name="calendar" /><span>{messages.nav.calendar}</span></Link>
      <div className="app-tab app-tab-slot" data-current={section === "profile" || undefined}>{profile}</div>
    </nav>
  );
}
