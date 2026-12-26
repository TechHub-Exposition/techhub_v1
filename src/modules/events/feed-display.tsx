"use client";

import { readFeedReturn } from "./feed-return";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { messages } from "@/lib/messages/en";
import { eventSearchHref, searchDates, searchModes, type EventSearch } from "./search-params";
import { feedHref, type FeedFilters } from "./feed-params";
import type { EventSearchOptions } from "./search-queries";

function dateForSearch(date: FeedFilters["date"]) {
  if (date === "this-week") return "week";
  if (date === "this-weekend") return "weekend";
  return "";
}

export function FeedDisplay({ children, options, search, filters = {} }: { children: ReactNode; options: EventSearchOptions | null; search?: EventSearch; filters?: FeedFilters }) {
  const [view, setView] = useState<"card" | "list">("card");
  const resultKey = search ? eventSearchHref(search) : feedHref(filters);

  const results = useRef<HTMLDivElement>(null);

  function remember(event: MouseEvent<HTMLDivElement>) {
    if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const link = event.target instanceof Element ? event.target.closest("a") : null;
    const card = link?.closest<HTMLElement>("[data-event-slug]");
    if (!card || !link?.pathname.startsWith("/e/")) return;
    const pages = Number(results.current?.querySelector<HTMLElement>("[data-loaded-pages]")?.dataset.loadedPages ?? 0);
    const feedReturn = { url: location.href, slug: card.dataset.eventSlug, top: card.getBoundingClientRect().top, view, pages };
    try {
      history.replaceState({ ...history.state, feedReturn }, "");
    } catch {
      // Navigation can still use the browser’s default scroll restoration.
    }
  }

  useEffect(() => {
    const root = results.current;
    const saved = readFeedReturn(history.state, location.href);
    if (!root || !saved) return;
    const { slug, top: previousTop } = saved;
    const interrupts = ["wheel", "touchstart", "keydown", "pointerdown"];
    // Additional cards can mount after the router has already restored scroll.
    let frame: number;
    const observer = new MutationObserver(restore);
    function stop() {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      for (const name of interrupts) window.removeEventListener(name, stop);
    }
    function restore() {
      const target = root?.querySelector<HTMLElement>(`[data-event-slug="${CSS.escape(slug)}"]`);
      if (!target) return;
      stop();
      window.scrollBy({ top: target.getBoundingClientRect().top - previousTop, behavior: "instant" });
    }
    const timeout = window.setTimeout(stop, 20000);
    for (const name of interrupts) window.addEventListener(name, stop);
    frame = requestAnimationFrame(() => {
      setView(saved.view);
      frame = requestAnimationFrame(() => {
        observer.observe(root, { childList: true, subtree: true });
        restore();
      });
    });
    return stop;
  }, [resultKey]);

  return (
    <div className="feed-display" data-view={view}>
      <FeedControls key={resultKey} options={options} search={search} filters={filters} view={view} setView={setView} />
      <div className="feed-results" ref={results} onClickCapture={remember}>{children}</div>
    </div>
  );
}

function FeedControls({ options, search, filters, view, setView }: {
  options: EventSearchOptions | null;
  search?: EventSearch;
  filters: FeedFilters;
  view: "card" | "list";
  setView: (view: "card" | "list") => void;
}) {
  const [query, setQuery] = useState(search?.q ?? "");
  const [type, setType] = useState(search?.type ?? filters.type ?? "");
  const [date, setDate] = useState<string>(search?.date ?? dateForSearch(filters.date));
  const dialog = useRef<HTMLDialogElement>(null);
  const labels = messages.home;
  const fields = options ? [
    { name: "topic", title: messages.search.topic, items: options.topics },
    { name: "city", title: messages.search.city, items: options.cities },
    { name: "institution", title: messages.search.institution, items: options.institutions },
  ] as const : [];

  return (
    <>
      <div className="feed-toolbar">
        <form action="/search#upcoming" method="get" role="search" className="feed-toolbar-search">
          <label className="sr-only" htmlFor="toolbar-search">{messages.search.heading}</label>
          <button type="submit" aria-label={labels.search}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></svg></button>
          <input id="toolbar-search" type="search" name="q" maxLength={200} placeholder={messages.search.placeholder} value={query} onChange={(event) => setQuery(event.target.value)} />
          {Object.entries(search ?? filters).map(([name, value]) => {
            if (!value || ["q", "after", "afterId", "following", "foryou"].includes(name)) return null;
            const applied = name === "date" && !search ? dateForSearch(filters.date) : value;
            return <input key={name} type="hidden" name={name} value={applied} />;
          })}
        </form>
        <button type="button" className="feed-toolbar-filter" onClick={() => dialog.current?.showModal()}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16M9 4v6m6-1v6m-7-1v6" /></svg><span>{labels.filterButton}</span></button>
        <div className="feed-view-switch" role="group" aria-label={labels.viewOptions}>
          <button type="button" aria-label={labels.cardView} aria-pressed={view === "card"} onClick={() => setView("card")}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" /></svg></button>
          <button type="button" aria-label={labels.listView} aria-pressed={view === "list"} onClick={() => setView("list")}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4 6h2M4 12h2M4 18h2" /></svg></button>
        </div>
      </div>
      <dialog ref={dialog} className="feed-filter-dialog" aria-labelledby="filter-dialog-title" onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        <form action="/search#upcoming" method="get" className="feed-filter-form">
          <header><div><h2 id="filter-dialog-title">{labels.allFiltersTitle}</h2><p>{labels.filterIntro}</p></div><button type="button" className="feed-filter-close" aria-label={labels.closeFilters} onClick={() => dialog.current?.close()}>×</button></header>
          <div className="feed-filter-body">
            <input type="hidden" name="q" value={query} />
            {!options && type && <input type="hidden" name="type" value={type} />}
            <fieldset className="feed-filter-group"><legend>{messages.search.date}</legend><div className="feed-filter-choices">{[{ value: "", label: messages.search.any }, ...searchDates.map((item) => ({ value: item, label: messages.search.dates[item] }))].map((item) => <label key={item.value}><input type="radio" name="date" value={item.value} checked={date === item.value} onChange={() => setDate(item.value)} /><span>{item.label}</span></label>)}</div>{date === "custom" && <div className="feed-filter-dates"><label>{messages.search.from}<input type="date" name="from" defaultValue={search?.from ?? ""} required /></label><label>{messages.search.to}<input type="date" name="to" defaultValue={search?.to ?? ""} required /></label></div>}</fieldset>
            <fieldset className="feed-filter-group"><legend>{messages.search.mode}</legend><div className="feed-filter-choices">{[{ value: "", label: messages.search.any }, ...searchModes.map((value) => ({ value, label: messages.search.modes[value] }))].map((item) => <label key={item.value}><input type="radio" name="mode" value={item.value} defaultChecked={(search?.mode ?? filters.mode ?? "") === item.value} /><span>{item.label}</span></label>)}</div></fieldset>
            <section className="feed-filter-group feed-filter-fields" aria-labelledby="filter-details-heading"><h3 id="filter-details-heading">{labels.filterDetails}</h3>
              {options ? <><label>{messages.search.type}<select name="type" value={type} onChange={(event) => setType(event.target.value)}><option value="">{messages.search.any}</option>{options.types.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>{type && options.subtypes.some((item) => item.type === type) && <label key={type}>{messages.search.subtype}<select name="subtype" defaultValue={search?.subtype ?? filters.subtype ?? ""}><option value="">{messages.search.any}</option>{options.subtypes.filter((item) => item.type === type).map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>}{fields.map(({ name, title, items }) => <label key={name}>{title}<select name={name} defaultValue={search?.[name] ?? (name === "city" ? filters.city : "") ?? ""}><option value="">{messages.search.any}</option>{items.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>)}</> : <p>{messages.search.filtersUnavailable}</p>}
            </section>
            <section className="feed-filter-group feed-filter-extra" aria-label={labels.filterMore}><label className="feed-filter-check"><input type="checkbox" name="price" value="free" defaultChecked={(search?.price ?? filters.price) === "free"} />{messages.search.free}</label><label className="feed-filter-check"><input type="checkbox" name="past" value="1" defaultChecked={search?.past === "1"} />{messages.search.past}</label></section>
          </div>
          <footer><Link href="/search#upcoming">{messages.search.clear}</Link><button type="submit">{labels.applyFilters}</button></footer>
        </form>
      </dialog>
      <aside className="feed-filter-sidebar" aria-labelledby="filter-sidebar-title">
        <form action="/search#upcoming" method="get" className="feed-filter-form">
          <header><div><h2 id="filter-sidebar-title">{labels.allFiltersTitle}</h2><p>{labels.filterIntro}</p></div></header>
          <div className="feed-filter-body">
            <input type="hidden" name="q" value={query} />
            {!options && type && <input type="hidden" name="type" value={type} />}
            <fieldset className="feed-filter-group"><legend>{messages.search.date}</legend><div className="feed-filter-choices">{[{ value: "", label: messages.search.any }, ...searchDates.map((item) => ({ value: item, label: messages.search.dates[item] }))].map((item) => <label key={item.value}><input type="radio" name="date" value={item.value} checked={date === item.value} onChange={() => setDate(item.value)} /><span>{item.label}</span></label>)}</div>{date === "custom" && <div className="feed-filter-dates"><label>{messages.search.from}<input type="date" name="from" defaultValue={search?.from ?? ""} required /></label><label>{messages.search.to}<input type="date" name="to" defaultValue={search?.to ?? ""} required /></label></div>}</fieldset>
            <fieldset className="feed-filter-group"><legend>{messages.search.mode}</legend><div className="feed-filter-choices">{[{ value: "", label: messages.search.any }, ...searchModes.map((value) => ({ value, label: messages.search.modes[value] }))].map((item) => <label key={item.value}><input type="radio" name="mode" value={item.value} defaultChecked={(search?.mode ?? filters.mode ?? "") === item.value} /><span>{item.label}</span></label>)}</div></fieldset>
            <details className="feed-filter-disclosure" open={Boolean(search?.type || search?.subtype || search?.topic || search?.city || search?.institution || search?.price || search?.past || filters.type || filters.city || filters.price)}><summary><span className="feed-filter-show-more">{labels.showMoreFilters}</span><span className="feed-filter-show-less">{labels.showFewerFilters}</span><span aria-hidden="true" className="feed-filter-chevron">›</span></summary>
              <section className="feed-filter-group feed-filter-fields" aria-labelledby="sidebar-details-heading"><h3 id="sidebar-details-heading">{labels.filterDetails}</h3>{options ? <><label>{messages.search.type}<select name="type" value={type} onChange={(event) => setType(event.target.value)}><option value="">{messages.search.any}</option>{options.types.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>{type && options.subtypes.some((item) => item.type === type) && <label key={type}>{messages.search.subtype}<select name="subtype" defaultValue={search?.subtype ?? filters.subtype ?? ""}><option value="">{messages.search.any}</option>{options.subtypes.filter((item) => item.type === type).map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>}{fields.map(({ name, title, items }) => <label key={name}>{title}<select name={name} defaultValue={search?.[name] ?? (name === "city" ? filters.city : "") ?? ""}><option value="">{messages.search.any}</option>{items.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>)}</> : <p>{messages.search.filtersUnavailable}</p>}</section>
              <section className="feed-filter-group feed-filter-extra" aria-label={labels.filterMore}><label className="feed-filter-check"><input type="checkbox" name="price" value="free" defaultChecked={(search?.price ?? filters.price) === "free"} />{messages.search.free}</label><label className="feed-filter-check"><input type="checkbox" name="past" value="1" defaultChecked={search?.past === "1"} />{messages.search.past}</label></section>
            </details>
          </div>
          <footer><Link href="/search#upcoming">{messages.search.clear}</Link><button type="submit">{labels.applyFilters}</button></footer>
        </form>
      </aside>
    </>
  );
}
