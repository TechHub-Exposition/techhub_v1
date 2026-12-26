import type { ReactNode } from "react";
import Link from "next/link";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { LoginRequiredLink } from "@/modules/identity";
import { PostFollows, PostFollowButton } from "@/modules/pages";
import { EmptyEvents } from "./empty-events";
import { EventCardView } from "./feed-cards";
import { feedHref } from "./feed-params";
import { showRecentlyHeld, thisWeekEvents } from "./home-rows";
import { eventPath } from "./paths";
import { getHomeRowEvents, getRecentlyHeldCards, type EventCard } from "./queries";

const L = messages.home;
/** Posts on `/` before "See all upcoming"; the full list with filters lives on /feed. */
const HOME_POST_LIMIT = 20;
const WEEK_LIMIT = 5;
const RECENT_LIMIT = 6;

const monthDay = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "Asia/Colombo" });
const dayOfMonth = new Intl.DateTimeFormat("en-US", { day: "numeric", timeZone: "Asia/Colombo" });

/** Feed tabs: "Upcoming" is this page; the rest are /feed filters (Following and For you need login there). */
function FeedTabs() {
  const tabs: { label: string; href: string; current?: boolean }[] = [
    { label: L.tabUpcoming, href: "/", current: true },
    { label: L.tabFollowing, href: feedHref({ following: "1" }) },
    { label: L.forYou, href: feedHref({ foryou: "1" }) },
    { label: L.thisWeek, href: feedHref({ date: "this-week" }) },
    { label: L.free, href: feedHref({ price: "free" }) },
    { label: L.online, href: feedHref({ mode: "online" }) },
  ];
  return (
    <nav className="home-tabs" aria-label={L.tabsLabel}>
      {tabs.map((tab) => (
        <Link key={tab.label} href={tab.href} prefetch={false} className="home-tab" aria-current={tab.current ? "page" : undefined}>{tab.label}</Link>
      ))}
    </nav>
  );
}

function SubmitPrompt() {
  return (
    <LoginRequiredLink href="/submit" className="home-compose">
      <span className="home-compose-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
      </span>
      <span className="home-compose-prompt">{L.composePrompt}</span>
      <span className="home-compose-btn">{L.composeAction}</span>
    </LoginRequiredLink>
  );
}

function ThisWeekPanel({ events }: { events: EventCard[] }) {
  // Late in the week the window can be empty: show what's next instead of an empty panel.
  const thisWeek = thisWeekEvents(events);
  // The feed is ranked by engagement; this panel is the "what's next" view, so it stays by date.
  const week = (thisWeek.length ? thisWeek : events.filter((event) => !event.ongoing))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    .slice(0, WEEK_LIMIT);
  if (week.length === 0) return null;
  return (
    <section className="home-panel" aria-labelledby="home-week-heading">
      <h2 id="home-week-heading">{thisWeek.length ? L.thisWeekRow : L.comingUp}</h2>
      <ul className="home-week">
        {week.map((event) => (
          <li key={event.slug}>
            <time dateTime={event.startsAt} className="home-week-date">
              <span>{monthDay.format(new Date(event.startsAt))}</span>
              <strong>{dayOfMonth.format(new Date(event.startsAt))}</strong>
            </time>
            <span className="home-week-text">
              <Link href={eventPath(event.slug)} prefetch={false}>{event.title}</Link>
              <span>{event.typeName}</span>
            </span>
          </li>
        ))}
      </ul>
      <Link href={thisWeek.length ? feedHref({ date: "this-week" }) : "/feed"} prefetch={false} className="home-panel-more">{L.viewAll} <span aria-hidden="true">→</span></Link>
    </section>
  );
}

/**
 * Home feed (social layout): tabs, a submit prompt, then upcoming events as posts, most engaging first.
 * The side column (wide screens) has this week's events plus whatever the caller adds. ISR-safe:
 * public client only; logged-in bits (reactions, login sheet) hydrate on the client.
 */
export async function HomeSocialFeed({ top, aside }: { top?: ReactNode; aside?: ReactNode }) {
  const events = await getHomeRowEvents();
  // FR-DISC-8a: a sparse feed gets a separate, clearly labelled list of recently ended events.
  const recent = showRecentlyHeld(events.length) ? await getRecentlyHeldCards(RECENT_LIMIT) : [];
  const urls = { storageUrl: publicEnv().NEXT_PUBLIC_SUPABASE_URL };
  const posts = events.slice(0, HOME_POST_LIMIT);
  const pageIds = [...new Set([...posts, ...recent].flatMap(e => e.hostPageId ? [e.hostPageId] : []))];
  function post(event: EventCard) {
    const follow = event.hostPageId && (
      <PostFollowButton pageId={event.hostPageId} name={event.hostName ?? messages.eventCard.unknownHost} />
    );
    return <EventCardView key={event.slug} event={event} urls={urls} post follow={follow} />;
  }
  return (
    <div className="home-social">
      <div className="home-social-main">
        <header className="home-social-heading">
          <h1>{L.headline}</h1>
          <FeedTabs />
        </header>
        <div className="home-compose-inline"><SubmitPrompt /></div>
        {top}
        <PostFollows pageIds={pageIds}>
          <section id="upcoming" className="home-posts" aria-labelledby="home-posts-heading">
            <h2 id="home-posts-heading" className="sr-only">{L.upcoming}</h2>
            {posts.length === 0 ? <EmptyEvents filtered={false} href="/" /> : posts.map(event => post(event))}
            {events.length > 0 && <Link href="/feed" prefetch={false} className="home-rows-all">{L.allUpcoming}</Link>}
          </section>
          {recent.length > 0 && (
            <section id="recently-held" className="home-posts home-recent" aria-labelledby="home-recent-heading">
              <header className="home-recent-heading">
                <h2 id="home-recent-heading">{L.recentlyHeld}</h2>
                <p>{L.recentlyHeldIntro}</p>
              </header>
              {recent.map(event => post(event))}
              <Link href="/calendar" prefetch={false} className="home-rows-all">{L.recentlyHeldMore}</Link>
            </section>
          )}
        </PostFollows>
      </div>
      <aside className="home-social-aside" aria-label={L.asideLabel}>
        <ThisWeekPanel events={events} />
        <SubmitPrompt />
        {aside}
      </aside>
    </div>
  );
}
