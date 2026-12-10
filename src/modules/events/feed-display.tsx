"use client";

import { useRef, useState, type ReactNode } from "react";
import { messages } from "@/lib/messages/en";
import { searchDates, searchModes, type EventSearch } from "./search-params";
import type { EventSearchOptions } from "./search-queries";

export function FeedDisplay({ children, options, search }: { children: ReactNode; options: EventSearchOptions | null; search?: EventSearch }) {
  const [view, setView] = useState<"card" | "list">("card");
  const [query, setQuery] = useState(search?.q ?? "");
  const [type, setType] = useState(search?.type ?? "");
  const [date, setDate] = useState<string>(search?.date ?? "");
  const dialog = useRef<HTMLDialogElement>(null);
  const labels = messages.home;
  const renderFilterForm = (sidebar: boolean) => {
    const FilterContainer = sidebar ? "details" : "div";
    return (
    <form action="/search#upcoming" method="get" className="feed-filter-form" onReset={() => { setType(""); setDate(""); }}>
          <header><div><h2 id={sidebar ? "filter-sidebar-title" : "filter-dialog-title"}>{labels.allFiltersTitle}</h2><p>{labels.filterIntro}</p></div>{!sidebar && <button type="button" className="feed-filter-close" aria-label={labels.closeFilters} onClick={() => dialog.current?.close()}>×</button>}</header>
          <div className="feed-filter-body">
            <input type="hidden" name="q" value={query} />
            <fieldset className="feed-filter-group"><legend>{messages.search.date}</legend><div className="feed-filter-choices">{[{ value: "", label: messages.search.any }, ...searchDates.map((item) => ({ value: item, label: messages.search.dates[item] }))].map((item) => <label key={item.value}><input type="radio" name="date" value={item.value} checked={date === item.value} onChange={() => setDate(item.value)} /><span>{item.label}</span></label>)}</div>{date === "custom" && <div className="feed-filter-dates"><label>{messages.search.from}<input type="date" name="from" defaultValue={search?.from ?? ""} required /></label><label>{messages.search.to}<input type="date" name="to" defaultValue={search?.to ?? ""} required /></label></div>}</fieldset>
            <fieldset className="feed-filter-group"><legend>{messages.search.mode}</legend><div className="feed-filter-choices">{[{ value: "", label: messages.search.any }, ...searchModes.map((mode) => ({ value: mode, label: messages.search.modes[mode] }))].map((item) => <label key={item.value}><input type="radio" name="mode" value={item.value} defaultChecked={(search?.mode ?? "") === item.value} /><span>{item.label}</span></label>)}</div></fieldset>
            <FilterContainer className="feed-filter-disclosure" open={sidebar ? Boolean(search?.type || search?.subtype || search?.topic || search?.city || search?.institution || search?.price || search?.past) : undefined}>
            {sidebar && <summary><span className="feed-filter-show-more">{labels.showMoreFilters}</span><span className="feed-filter-show-less">{labels.showFewerFilters}</span><span aria-hidden="true" className="feed-filter-chevron">›</span></summary>}
            <section className="feed-filter-group feed-filter-fields" aria-labelledby={sidebar ? "sidebar-details-heading" : "filter-details-heading"}><h3 id={sidebar ? "sidebar-details-heading" : "filter-details-heading"}>{labels.filterDetails}</h3>
            {options ? <>
              <label>{messages.search.type}<select name="type" value={type} onChange={(event) => setType(event.target.value)}><option value="">{messages.search.any}</option>{options.types.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>
              {type && options.subtypes.some((item) => item.type === type) && <label key={type}>{messages.search.subtype}<select name="subtype" defaultValue={search?.subtype ?? ""}><option value="">{messages.search.any}</option>{options.subtypes.filter((item) => item.type === type).map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>}
              {([ ["topic", messages.search.topic, options.topics], ["city", messages.search.city, options.cities], ["institution", messages.search.institution, options.institutions] ] as const).map(([name, title, items]) => <label key={name}>{title}<select name={name} defaultValue={search?.[name] ?? ""}><option value="">{messages.search.any}</option>{items.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>)}
            </> : <p>{messages.search.filtersUnavailable}</p>}</section>
            <section className="feed-filter-group feed-filter-extra" aria-label={sidebar ? undefined : labels.filterMore} aria-labelledby={sidebar ? "sidebar-more-heading" : undefined}>{sidebar && <h3 id="sidebar-more-heading">{labels.filterMore}</h3>}
            <label className="feed-filter-check"><input type="checkbox" name="price" value="free" defaultChecked={search?.price === "free"} />{messages.search.free}</label>
            <label className="feed-filter-check"><input type="checkbox" name="past" value="1" defaultChecked={search?.past === "1"} />{messages.search.past}</label>
            </section>
            </FilterContainer>
          </div>
          <footer><button type="reset">{messages.search.clear}</button><button type="submit">{labels.applyFilters}</button></footer>
        </form>
    );
  };
  return (
    <div className="feed-display" data-view={view}>
      <div className="feed-toolbar">
        <form action="/search#upcoming" method="get" role="search" className="feed-toolbar-search">
          <label className="sr-only" htmlFor="toolbar-search">{messages.search.heading}</label>
          <button type="submit" aria-label={labels.search}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></svg></button>
          <input id="toolbar-search" type="search" name="q" maxLength={200} placeholder={messages.search.placeholder} value={query} onChange={(event) => setQuery(event.target.value)} />
        </form>
        <button type="button" className="feed-toolbar-filter" onClick={() => dialog.current?.showModal()}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16M9 4v6m6-1v6m-7-1v6" /></svg><span>{labels.filterButton}</span></button>
        <div className="feed-view-switch" role="group" aria-label={labels.viewOptions}>
          <button type="button" aria-label={labels.cardView} aria-pressed={view === "card"} onClick={() => setView("card")}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" /></svg></button>
          <button type="button" aria-label={labels.listView} aria-pressed={view === "list"} onClick={() => setView("list")}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4 6h2M4 12h2M4 18h2" /></svg></button>
        </div>
      </div>
      <dialog ref={dialog} className="feed-filter-dialog" aria-labelledby="filter-dialog-title" onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        {renderFilterForm(false)}
      </dialog>
      <aside className="feed-filter-sidebar" aria-labelledby="filter-sidebar-title">{renderFilterForm(true)}</aside>
      <div className="feed-results">{children}</div>
    </div>
  );
}
