"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { messages } from "@/lib/messages/en";

export function SiteNavigation({ brand, submit, actions }: { brand: ReactNode; submit: ReactNode; actions: ReactNode }) {
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const open = openOn === pathname;
  if (openOn !== null && !open) setOpenOn(null);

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
        {brand}
      </Link>
      <button
        type="button"
        className="site-menu-toggle"
        ref={toggle}
        aria-expanded={open}
        aria-controls="site-menu"
        onClick={() => setOpenOn(open ? null : pathname)}
      >
        {messages.nav.menu}
        <span aria-hidden="true" className="site-menu-icon" />
      </button>
      <div id="site-menu" className="site-menu" data-open={open}>
        <div className="site-discovery-links">
          <Link className="nav-link" href="/" aria-current={pathname === "/" ? "page" : undefined}
            onNavigate={() => setOpenOn(null)}>
            {messages.nav.discover}
          </Link>
          <Link className="nav-link" href="/search" aria-current={pathname === "/search" ? "page" : undefined}
            onNavigate={() => setOpenOn(null)}>
            {messages.nav.search}
          </Link>
          {submit}
        </div>
        <div className="site-header-actions">{actions}</div>
      </div>
    </nav>
  );
}
