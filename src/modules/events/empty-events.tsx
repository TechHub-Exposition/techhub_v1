import Link from "next/link";
import { messages } from "@/lib/messages/en";

/** Nothing to list. Always offers somewhere to go next, so an empty result is never a dead end. */
export function EmptyEvents({ filtered, href, pastHref }: { filtered: boolean; href: string; pastHref?: string }) {
  const labels = messages.eventEmpty;
  const links = filtered
    ? [
        ...(pastHref ? [{ href: pastHref, label: labels.includePast }] : []),
        { href: "/explore", label: labels.allUpcoming },
        { href: "/calendar", label: labels.calendar },
      ]
    : [
        { href: "/calendar", label: labels.calendar },
        { href: "/pages", label: labels.pages },
      ];
  return (
    <div className="event-empty-state" role="status">
      <h2>{filtered ? labels.noResults : labels.noEvents}</h2>
      <p>{filtered ? labels.tryDifferent : labels.checkBack}</p>
      {filtered ? <Link href={href} prefetch={false}>{labels.clear}</Link> : null}
      <ul className="event-empty-links">
        {links.map((link) => <li key={link.href}><Link href={link.href} prefetch={false}>{link.label}</Link></li>)}
      </ul>
    </div>
  );
}
