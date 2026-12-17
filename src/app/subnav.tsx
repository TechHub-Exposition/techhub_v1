"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type SubnavItem = { href: string; label: string; exact?: boolean; testId?: string };

/** Section tabs for the account and admin areas. One look, with the current section marked. */
export function Subnav({ label, items }: { label: string; items: SubnavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="subnav" aria-label={label}>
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
