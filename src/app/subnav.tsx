"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export type SubnavItem = { href: string; label: string; exact?: boolean; testId?: string };

/** Section tabs for the account and admin areas. One look, with the current section marked. */
export function Subnav({ label, items }: { label: string; items: SubnavItem[] }) {
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);
  // The row scrolls sideways on phones: bring the current tab into view without moving the page.
  useEffect(() => {
    const row = nav.current;
    const tab = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && tab) row.scrollLeft = tab.offsetLeft - row.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
  }, [pathname]);
  return (
    <nav ref={nav} className="subnav" aria-label={label}>
      {items.map((item) => {
        const current = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link key={item.href} href={item.href} className="subnav-link" aria-current={current ? "page" : undefined} data-testid={item.testId}>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
