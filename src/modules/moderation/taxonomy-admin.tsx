"use client";
import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { messages } from "@/lib/messages/en";
import {
  addCityAction,
  addSubtypeAction,
  addTopicAction,
  deleteCityAction,
  deleteLandingCopyAction,
  deleteSubtypeAction,
  deleteTopicAction,
  updateCityAction,
  updateSubtypeAction,
  updateTopicAction,
  upsertLandingCopyAction,
} from "./taxonomy-actions";
import { LANDING_COPY_FACETS, type CityRow, type EventTypeRow, type LandingCopyRow, type SubtypeRow, type TopicRow } from "./taxonomy";

const m = messages.admin;

function useAction() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  function run(action: () => Promise<{ ok: boolean; error?: string }>, onOk?: () => void) {
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await action();
      setPending(false);
      if (!result.ok) setError(result.error ?? messages.errors.generic);
      else {
        onOk?.();
        router.refresh();
      }
    });
  }
  return { pending, error, run };
}

function CitiesSection({ cities }: { cities: CityRow[] }) {
  const { pending, error, run } = useAction();
  const [slug, setSlug] = useState("");
  const [name, setName] = useState("");
  const [district, setDistrict] = useState("");

  return (
    <section className="card flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-fg">{m.cities}</h2>
      {error && <p className="text-sm text-danger">{error}</p>}
      <ul className="flex flex-col gap-2">
        {cities.map((city) => (
          <li key={city.slug} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="w-32 font-medium text-fg">{city.name}</span>
            <span className="text-fg-muted">/{city.slug}</span>
            <input
              className="input w-40"
              defaultValue={city.district ?? ""}
              disabled={pending}
              onBlur={(ev) =>
                run(() => updateCityAction({ slug: city.slug, name: city.name, district: ev.target.value, sort: city.sort }))
              }
            />
            <button type="button" className="btn-danger" disabled={pending} onClick={() => run(() => deleteCityAction({ slug: city.slug }))}>
              {m.delete}
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
        <input className="input" placeholder={m.slug} value={slug} onChange={(ev) => setSlug(ev.target.value)} disabled={pending} />
        <input className="input" placeholder={m.name} value={name} onChange={(ev) => setName(ev.target.value)} disabled={pending} />
        <input
          className="input"
          placeholder={m.district}
          value={district}
          onChange={(ev) => setDistrict(ev.target.value)}
          disabled={pending}
        />
        <button
          type="button"
          className="btn-primary"
          disabled={pending || !slug || !name}
          onClick={() => run(() => addCityAction({ slug, name, district, sort: 0 }), () => { setSlug(""); setName(""); setDistrict(""); })}
        >
          {m.add}
        </button>
      </div>
    </section>
  );
}

function TopicsSection({ topics }: { topics: TopicRow[] }) {
  const { pending, error, run } = useAction();
  const [slug, setSlug] = useState("");
  const [name, setName] = useState("");

  return (
    <section className="card flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-fg">{m.topics}</h2>
      {error && <p className="text-sm text-danger">{error}</p>}
      <ul className="flex flex-col gap-2">
        {topics.map((topic) => (
          <li key={topic.slug} className="flex flex-wrap items-center gap-2 text-sm">
            <input
              className="input w-40"
              defaultValue={topic.name}
              disabled={pending}
              onBlur={(ev) => run(() => updateTopicAction({ slug: topic.slug, name: ev.target.value, sort: topic.sort }))}
            />
            <span className="text-fg-muted">/{topic.slug}</span>
            <button
              type="button"
              className="btn-danger"
              disabled={pending}
              onClick={() => run(() => deleteTopicAction({ slug: topic.slug }))}
            >
              {m.delete}
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
        <input className="input" placeholder={m.slug} value={slug} onChange={(ev) => setSlug(ev.target.value)} disabled={pending} />
        <input className="input" placeholder={m.name} value={name} onChange={(ev) => setName(ev.target.value)} disabled={pending} />
        <button
          type="button"
          className="btn-primary"
          disabled={pending || !slug || !name}
          onClick={() => run(() => addTopicAction({ slug, name, sort: 0 }), () => { setSlug(""); setName(""); })}
        >
          {m.add}
        </button>
      </div>
    </section>
  );
}

function SubtypesSection({ subtypes, eventTypes }: { subtypes: SubtypeRow[]; eventTypes: EventTypeRow[] }) {
  const { pending, error, run } = useAction();
  const [type, setType] = useState(eventTypes[0]?.slug ?? "");
  const [slug, setSlug] = useState("");
  const [name, setName] = useState("");

  return (
    <section className="card flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-fg">{m.subtypes}</h2>
      {error && <p className="text-sm text-danger">{error}</p>}
      <ul className="flex flex-col gap-2">
        {subtypes.map((subtype) => (
          <li key={`${subtype.type}/${subtype.slug}`} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="w-28 text-fg-muted">{subtype.type}</span>
            <input
              className="input w-40"
              defaultValue={subtype.name}
              disabled={pending}
              onBlur={(ev) =>
                run(() => updateSubtypeAction({ type: subtype.type, slug: subtype.slug, name: ev.target.value, sort: subtype.sort }))
              }
            />
            <span className="text-fg-muted">/{subtype.slug}</span>
            <button
              type="button"
              className="btn-danger"
              disabled={pending}
              onClick={() => run(() => deleteSubtypeAction({ type: subtype.type, slug: subtype.slug }))}
            >
              {m.delete}
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
        <select className="input" value={type} onChange={(ev) => setType(ev.target.value)} disabled={pending}>
          {eventTypes.map((et) => (
            <option key={et.slug} value={et.slug}>
              {et.name}
            </option>
          ))}
        </select>
        <input className="input" placeholder={m.slug} value={slug} onChange={(ev) => setSlug(ev.target.value)} disabled={pending} />
        <input className="input" placeholder={m.name} value={name} onChange={(ev) => setName(ev.target.value)} disabled={pending} />
        <button
          type="button"
          className="btn-primary"
          disabled={pending || !type || !slug || !name}
          onClick={() => run(() => addSubtypeAction({ type, slug, name, sort: 0 }), () => { setSlug(""); setName(""); })}
        >
          {m.add}
        </button>
      </div>
    </section>
  );
}

function LandingCopySection({ rows }: { rows: LandingCopyRow[] }) {
  const { pending, error, run } = useAction();
  const [facet, setFacet] = useState<string>(LANDING_COPY_FACETS[0]);
  const [key, setKey] = useState("");
  const [introMd, setIntroMd] = useState("");

  return (
    <section className="card flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-fg">{m.landingCopy}</h2>
      {error && <p className="text-sm text-danger">{error}</p>}
      <ul className="flex flex-col gap-2">
        {rows.map((row) => (
          <li key={`${row.facet}/${row.key}`} className="flex flex-col gap-1 border-b border-line/50 pb-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-24 text-fg-muted">{row.facet}</span>
              <span className="font-medium text-fg">{row.key}</span>
              <button
                type="button"
                className="btn-danger"
                disabled={pending}
                onClick={() => run(() => deleteLandingCopyAction({ facet: row.facet, key: row.key }))}
              >
                {m.delete}
              </button>
            </div>
            <p className="text-fg-muted">{row.introMd}</p>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2 border-t border-line pt-3">
        <div className="flex flex-wrap gap-2">
          <select className="input" value={facet} onChange={(ev) => setFacet(ev.target.value)} disabled={pending}>
            {LANDING_COPY_FACETS.map((f: string) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
          <input className="input" placeholder={m.key} value={key} onChange={(ev) => setKey(ev.target.value)} disabled={pending} />
        </div>
        <textarea
          className="input"
          placeholder={m.introMarkdown}
          value={introMd}
          onChange={(ev) => setIntroMd(ev.target.value)}
          disabled={pending}
          rows={3}
        />
        <button
          type="button"
          className="btn-primary self-start"
          disabled={pending || !key || !introMd}
          onClick={() =>
            run(() => upsertLandingCopyAction({ facet: facet as (typeof LANDING_COPY_FACETS)[number], key, introMd }), () => {
              setKey("");
              setIntroMd("");
            })
          }
        >
          {m.save}
        </button>
      </div>
    </section>
  );
}

/** FR-ADM-13: admin management of cities, subtypes, topics and landing-page copy. */
export function TaxonomyAdmin({
  cities,
  topics,
  subtypes,
  eventTypes,
  landingCopy,
}: {
  cities: CityRow[];
  topics: TopicRow[];
  subtypes: SubtypeRow[];
  eventTypes: EventTypeRow[];
  landingCopy: LandingCopyRow[];
}) {
  return (
    <div className="flex flex-col gap-4">
      <CitiesSection cities={cities} />
      <TopicsSection topics={topics} />
      <SubtypesSection subtypes={subtypes} eventTypes={eventTypes} />
      <LandingCopySection rows={landingCopy} />
    </div>
  );
}
