"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { messages } from "@/lib/messages/en";

function NavIcon({ name }: { name: "home" | "about" | "events" | "submit" }) {
  return <svg className="site-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {name === "home" ? <><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" /><path d="M9 21v-7h6v7" /></> : name === "about" ? <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></> : name === "events" ? <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4M16 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01" /></> : <path d="M12 5v14M5 12h14" />}
  </svg>;
}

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

export function SiteNavigation({ brand, submit, actions }: { brand: ReactNode; submit: ReactNode; actions: ReactNode }) {
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const open = openOn === pathname;
  if (openOn !== null && !open) setOpenOn(null);

  useEffect(() => {
    const syncActive = () => {
      const { pathname: path, search, hash } = window.location;
      const type = new URLSearchParams(search).get("type");
      if ((path === "/feed" || path === "/search") && type && eventTypes.some((item) => item.slug === type)) setActive(type);
      else if (path === "/" && hash === "#about") setActive("about");
      else if (path === "/" && hash === "#upcoming") setActive("events");
      else setActive(path === "/" ? "home" : null);
    };
    syncActive();
    window.addEventListener("popstate", syncActive);
    window.addEventListener("hashchange", syncActive);
    return () => { window.removeEventListener("popstate", syncActive); window.removeEventListener("hashchange", syncActive); };
  }, [pathname]);

  return (
    <nav
      className="site-header-inner"
      aria-label={messages.nav.main}
      onKeyDown={(event) => {
        if (!open || event.defaultPrevented || event.key !== "Escape") return;
        event.preventDefault();
        setOpenOn(null);
        toggle.current?.focus();
      }}
    >
      <Link href="/" className="site-brand" onNavigate={() => setOpenOn(null)}>
        <span className="site-brand-initial" aria-hidden="true">T<span>H</span></span>
        <span className="site-brand-full">{brand}</span>
      </Link>
      <button
        type="button"
        className="site-menu-toggle"
        ref={toggle}
        aria-expanded={open}
        aria-controls="site-menu"
        aria-label={open ? messages.nav.closeMenu : messages.nav.openMenu}
        onClick={() => setOpenOn(open ? null : pathname)}
      >
        <span aria-hidden="true" className="site-menu-symbol">+</span>
      </button>
      <button type="button" className="site-menu-backdrop" data-open={open} aria-label={messages.nav.closeMenu} tabIndex={open ? 0 : -1} onClick={() => { setOpenOn(null); toggle.current?.focus(); }} />
      <div id="site-menu" className="site-menu" data-open={open}>
        <div className="site-discovery-links">
          <div className="site-submit-link"><NavIcon name="submit" />{submit}</div>
          <Link className="nav-link" href="/" aria-current={active === "home" ? "page" : undefined}
            onNavigate={() => { setActive("home"); setOpenOn(null); }}>
            <NavIcon name="home" /><span className="site-nav-label">{messages.nav.home}</span>
          </Link>
          <Link className="nav-link" href="/#about" aria-current={active === "about" ? "location" : undefined} onNavigate={() => { setActive("about"); setOpenOn(null); }}>
            <NavIcon name="about" /><span className="site-nav-label">{messages.nav.about}</span>
          </Link>
          <Link className="nav-link" href="/#upcoming" aria-current={active === "events" ? "location" : undefined} onNavigate={() => { setActive("events"); setOpenOn(null); }}>
            <NavIcon name="events" /><span className="site-nav-label">{messages.nav.events}</span>
          </Link>
          <div className="site-event-types" role="group" aria-label={messages.nav.events}>
          {eventTypes.map((type) => (
            <Link key={type.slug} className="nav-link" href={`/feed?type=${type.slug}#upcoming`} prefetch={false} aria-current={active === type.slug ? "page" : undefined} onNavigate={() => { setActive(type.slug); setOpenOn(null); }}>
              <svg className="site-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={type.path} /></svg>
              <span className="site-nav-label">{type.label}</span>
            </Link>
          ))}
          </div>
        </div>
        <div className="site-header-actions">{actions}</div>
      </div>
    </nav>
  );
}
