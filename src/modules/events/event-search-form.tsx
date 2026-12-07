"use client";

import { useState } from "react";
import Link from "next/link";
import { messages } from "@/lib/messages/en";
import { searchDates, searchModes, type EventSearch } from "./search-params";
import type { EventSearchOptions } from "./search-queries";

const labels = messages.search;

function SearchSelect({ name, label, value, options }: {
  name: string;
  label: string;
  value?: string;
  options: { slug: string; name: string }[];
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-sm">
      {label}
      <select name={name} defaultValue={value ?? ""} className="input w-full">
        <option value="">{labels.any}</option>
        {options.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
      </select>
    </label>
  );
}

export function EventSearchForm({ search, options }: {
  search: Partial<EventSearch>;
  options: EventSearchOptions | null;
}) {
  const [type, setType] = useState(search.type ?? "");
  const [subtype, setSubtype] = useState(search.subtype ?? "");
  const subtypes = options?.subtypes.filter((item) => item.type === type) ?? [];

  return (
    <form action="/search" method="get" role="search" className="card flex flex-col gap-5">
      <label className="flex flex-col gap-1.5 text-sm" htmlFor="event-search-query">{labels.query}</label>
      <input id="event-search-query" name="q" type="search" defaultValue={search.q} maxLength={200}
        placeholder={labels.placeholder} className="input -mt-3 w-full" />

      <fieldset className="min-w-0">
        <legend className="mb-3 text-base font-semibold">{labels.filters}</legend>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {options && (
            <>
              <label className="flex min-w-0 flex-col gap-1.5 text-sm">
                {labels.type}
                <select name="type" value={type} onChange={(event) => {
                  setType(event.target.value);
                  setSubtype("");
                }} className="input w-full">
                  <option value="">{labels.any}</option>
                  {options.types.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}
                </select>
              </label>
              {type && subtypes.length > 0 && (
                <label className="flex min-w-0 flex-col gap-1.5 text-sm">
                  {labels.subtype}
                  <select name="subtype" value={subtype} onChange={(event) => setSubtype(event.target.value)} className="input w-full">
                    <option value="">{labels.any}</option>
                    {subtypes.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}
                  </select>
                </label>
              )}
              <SearchSelect name="topic" label={labels.topic} value={search.topic} options={options.topics} />
              <SearchSelect name="city" label={labels.city} value={search.city} options={options.cities} />
              <SearchSelect name="institution" label={labels.institution} value={search.institution} options={options.institutions} />
            </>
          )}
          <SearchSelect name="mode" label={labels.mode} value={search.mode}
            options={searchModes.map((slug) => ({ slug, name: labels.modes[slug] }))} />
          <SearchSelect name="price" label={labels.price} value={search.price} options={[{ slug: "free", name: labels.free }]} />
          <SearchSelect name="date" label={labels.date} value={search.date}
            options={searchDates.map((slug) => ({ slug, name: labels.dates[slug] }))} />
          <label className="flex items-center gap-2 self-end text-sm">
            <input type="checkbox" name="past" value="1" defaultChecked={search.past === "1"} className="size-5 accent-gold-200" />
            {labels.past}
          </label>
          <div className="search-date-range gap-4 sm:col-span-2 sm:grid-cols-2 lg:col-span-3">
            <label className="flex min-w-0 flex-col gap-1.5 text-sm">
              {labels.from}
              <input type="date" name="from" defaultValue={search.from} className="input w-full" />
            </label>
            <label className="flex min-w-0 flex-col gap-1.5 text-sm">
              {labels.to}
              <input type="date" name="to" defaultValue={search.to} className="input w-full" />
            </label>
          </div>
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn-solid">{labels.submit}</button>
        <Link href="/search" prefetch={false} className="btn-secondary">{labels.clear}</Link>
      </div>
    </form>
  );
}
