import Link from "next/link";
import { Avatar } from "@/lib/avatar";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { VerifiedBadge } from "@/lib/verified-badge";
import { listApprovedPages } from "./queries";

const p = messages.pages;
const TOP_PAGES = 5;

/**
 * Home side panel: pages worth following. ISR-safe (public client, no per-user follow state; the
 * Follow button lives on each page, which avoids one Server Action per row here).
 */
export async function PagesToFollow() {
  const { pages } = await listApprovedPages({});
  const top = pages.slice(0, TOP_PAGES);
  if (top.length === 0) return null;
  const storageUrl = publicEnv().NEXT_PUBLIC_SUPABASE_URL;
  return (
    <section className="home-panel" aria-labelledby="home-pages-heading">
      <h2 id="home-pages-heading">{p.toFollowHeading}</h2>
      <ul className="home-pages">
        {top.map((page) => (
          <li key={page.id}>
            <Avatar src={page.logoPath ? `${storageUrl}/storage/v1/object/public/${page.logoPath}` : null} name={page.name} size={40} />
            <span className="home-pages-text">
              <span className="home-pages-name"><Link href={`/p/${page.handle}`} prefetch={false}>{page.name}</Link><VerifiedBadge verified={page.verified} /></span>
              <span>{[p.types[page.type], page.followers > 0 && p.followers(page.followers)].filter(Boolean).join(" · ")}</span>
            </span>
          </li>
        ))}
      </ul>
      <Link href="/pages" prefetch={false} className="home-panel-more">{p.seeAllPages} <span aria-hidden="true">→</span></Link>
    </section>
  );
}
