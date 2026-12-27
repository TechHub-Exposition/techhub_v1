"use client";
import Script from "next/script";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { formatEventDateTimeSlt } from "@/lib/format-slt";
import { getHostname } from "@/lib/safe-url";
import { publicEnv } from "@/lib/env";
import { PriceField, pricingFromLkr, priceInLkr, type Pricing } from "./price-field";
import { explainEventError } from "./event-form-error";
import { messages } from "@/lib/messages/en";
import { submitEventAction } from "./actions";
import { CoverField } from "./cover-field";
import { withHttps, type EventLinks } from "./field-rules";
import { EventWebsiteField, RegistrationUrlField, SocialLinksFields, UrlInput } from "./link-fields";
import { TextAreaField } from "./text-area-field";
import { eventEditPath, eventPath, eventPreviewPath } from "./paths";
import type { FaqInput, OrgInput, PersonInput, PrizeInput, ScheduleItemInput } from "./schemas";
import { fromSltInputValue } from "./slt-datetime";
import { draftKey, hasContent, parseDraft, readStoredDraft, storeDraft } from "./submit-draft";
import type { SubmitFormLookups } from "./submit-queries";
import { PeopleEditor } from "./people-editor";
import { ScheduleEditor } from "./schedule-editor";
import { OrgsEditor } from "./orgs-editor";
import { PrizesEditor } from "./prizes-editor";
import { FaqsEditor } from "./faqs-editor";
import { DetailsEditor } from "./details-editor";
import { KeyDatesEditor } from "./key-dates-editor";
import { keyDatesFromDraft, type KeyDateDraft } from "./key-dates";

const f = messages.submit;

function SubmissionHeading({ step }: { step: number }) {
  return (
    <h2 className="flex items-center gap-3 border-t border-line pt-5 text-lg font-semibold text-fg">
      <span aria-hidden="true" className="text-sm font-bold tabular-nums text-gold-200">{String(step).padStart(2, "0")}</span>
      {f.steps[step - 1]}
    </h2>
  );
}

type TurnstileApi = {
  render: (el: Element, opts: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

function turnstileApi(): TurnstileApi | undefined {
  return (window as unknown as { turnstile?: TurnstileApi }).turnstile;
}

function Field({ id, label, help, children }: { id: string; label: string; help?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-fg">
        {label}
      </label>
      {children}
      {help && <p id={`${id}-help`} className="text-xs text-fg-subtle">{help}</p>}
    </div>
  );
}

type FormState = {
  type: string;
  subtype: string;
  topics: string[];
  title: string;
  summary: string;
  description_md: string;
  starts_at: string;
  ends_at: string;
  mode: "in_person" | "online" | "hybrid";
  venue_name: string;
  address: string;
  city: string;
  online_url: string;
  registration_mode: "url" | "none";
  registration_url: string;
  photo_album_url: string;
  social_links: EventLinks;
  host: string; // "me" or a page id
  host_institution_id: string;
  cover_path: string;
  pricing: Pricing;
  capacity: string;
  tags: string;
  submitter_note: string;
  people: PersonInput[];
  schedule: ScheduleItemInput[];
  orgs: OrgInput[];
  prizes: PrizeInput[];
  faqs: FaqInput[];
  keyDates: KeyDateDraft[];
  details: Record<string, unknown>;
};

const initialState: FormState = {
  type: "",
  subtype: "",
  topics: [],
  title: "",
  summary: "",
  description_md: "",
  starts_at: "",
  ends_at: "",
  mode: "in_person",
  venue_name: "",
  address: "",
  city: "",
  online_url: "",
  registration_mode: "url",
  registration_url: "",
  photo_album_url: "",
  social_links: {},
  host: "me",
  host_institution_id: "",
  cover_path: "",
  pricing: pricingFromLkr(0),
  capacity: "",
  tags: "",
  submitter_note: "",
  people: [],
  schedule: [],
  orgs: [],
  prizes: [],
  faqs: [],
  keyDates: [],
  details: {},
};

const noSubscription = () => () => {};

function SubmissionReview({ form }: { form: FormState }) {
  const amount = priceInLkr(form.pricing);
  const price = amount === undefined ? f.missingDetail
    : amount === null ? messages.eventPricing.unknown
    : amount === 0 ? messages.eventPricing.free : `LKR ${amount.toLocaleString("en-LK")}`;
  const rows = [
    [messages.eventLinks.website, form.social_links.website ? getHostname(withHttps(form.social_links.website)) : messages.eventLinks.noWebsite],
    [f.starts, form.starts_at && formatEventDateTimeSlt(fromSltInputValue(form.starts_at))],
    [f.ends, form.ends_at && formatEventDateTimeSlt(fromSltInputValue(form.ends_at))],
    [messages.eventPricing.label, price],
    [f.registrationMode, form.registration_mode === "none" ? f.registrationModeNone : getHostname(form.registration_url)],
  ];
  return (
    <div className="rounded-xl border border-line bg-surface-2 p-4 text-sm">
      <p className="mb-3 text-fg-muted">{f.reviewHelp}</p>
      <dl className="grid gap-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex flex-wrap justify-between gap-x-4">
            <dt className="text-fg-muted">{label}</dt>
            <dd className="font-semibold text-fg [overflow-wrap:anywhere]">{value || f.missingDetail}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * FR-SUB-1..3, -7, FR-TYPE-1, -9, FR-INST-2 (#26). One screen, not steps: the type picker gates
 * everything below it, then core fields, then only the sections the chosen type uses - in T1,
 * People and Schedule (Organisations/Prizes/FAQ are T1.5, see the note above this component).
 */
export function EventSubmitForm({
  lookups,
  userId,
  allowJustMe = false,
  initialPageId,
}: {
  lookups: SubmitFormLookups;
  userId: string;
  /** FR-ORG-3: only Techhub admins may post an event with no host page. */
  allowJustMe?: boolean;
  /** Preselects the host page (from /submit?page=<handle>). */
  initialPageId?: string;
}) {
  const router = useRouter();
  const defaultHost = initialPageId ?? (allowJustMe ? "me" : (lookups.myPages[0]?.id ?? "me"));
  const [form, setForm] = useState<FormState>(() => ({ ...initialState, host: defaultHost }));
  // FR-SUB-14: the stored draft is offered on the type picker, never applied without asking.
  const storageKey = draftKey(userId);
  const [openedAt] = useState(() => Date.now());
  const [startedAt, setStartedAt] = useState(openedAt);
  const [uploadsDropped, setUploadsDropped] = useState(false);
  const [draftDiscarded, setDraftDiscarded] = useState(false);
  const storedDraft = useSyncExternalStore(noSubscription, () => readStoredDraft(storageKey), () => null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ href: string; editHref: string; pending: boolean; failedSections: string[] } | null>(null);
  const [coverUploading, setCoverUploading] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileLoaded, setTurnstileLoaded] = useState(false);
  const widgetId = useRef<string | null>(null);
  const siteKey = publicEnv().NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  const selectedType = lookups.eventTypes.find((t) => t.slug === form.type);
  const subtypesForType = lookups.eventSubtypes.filter((s) => s.type === form.type);
  const sections = selectedType?.sections ?? [];
  const showPeople = sections.includes("people");
  const showSchedule = sections.includes("schedule");
  const showOrgs = sections.includes("orgs");
  const showPrizes = sections.includes("prizes");
  const showFaqs = sections.includes("faq");
  const sectionTitles: Record<string, string> = {
    prizes: f.prizesSectionTitle,
    schedule: f.scheduleSectionTitle,
    people: f.peopleSectionTitle,
    orgs: f.orgsSectionTitle,
    faq: f.faqsSectionTitle,
  };
  const optionalSections = [
    ...sections.filter((s) => s in sectionTitles).map((s) => selectedType?.sectionLabels[s] ?? sectionTitles[s]),
    f.moreDetailsExtras,
  ];
  // A continued draft that already has these opens with them showing.
  const [hasDetails, setHasDetails] = useState(false);

  useEffect(() => {
    if (form.type && hasContent(form)) storeDraft(storageKey, { form, startedAt, savedAt: Date.now() });
  }, [form, startedAt, storageKey]);

  // Only while the form is still blank: once the person is typing, that is the draft.
  const offered = form.type || hasContent(form) || draftDiscarded ? null : parseDraft(storedDraft, initialState, openedAt);
  const draft = offered && lookups.eventTypes.some((t) => t.slug === offered.form.type) ? offered : null;

  function continueDraft() {
    if (!draft) return;
    const { host } = draft.form;
    const canHost = host === "me" ? allowJustMe : lookups.myPages.some((p) => p.id === host);
    setForm({ ...draft.form, host: canHost ? host : defaultHost });
    setStartedAt(draft.startedAt);
    setUploadsDropped(draft.uploadsDropped);
    const d = draft.form;
    setHasDetails([d.people, d.schedule, d.orgs, d.prizes, d.faqs, Object.keys(d.details)].some((list) => list.length > 0));
  }

  function discardDraft() {
    storeDraft(storageKey, null);
    setDraftDiscarded(true);
  }

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function pickType(slug: string) {
    const next = lookups.eventTypes.find((t) => t.slug === slug);
    const nextSections = next?.sections ?? [];
    const willDropPeople = form.people.length > 0 && !nextSections.includes("people");
    const willDropSchedule = form.schedule.length > 0 && !nextSections.includes("schedule");
    const willDropOrgs = form.orgs.length > 0 && !nextSections.includes("orgs");
    const willDropPrizes = form.prizes.length > 0 && !nextSections.includes("prizes");
    const willDropFaqs = form.faqs.length > 0 && !nextSections.includes("faq");
    if (
      (willDropPeople || willDropSchedule || willDropOrgs || willDropPrizes || willDropFaqs) &&
      !window.confirm(f.typeSwitchWarning)
    ) {
      return;
    }
    setForm((prev) => ({
      ...prev,
      type: slug,
      subtype: "",
      details: {},
      people: willDropPeople ? [] : prev.people,
      schedule: willDropSchedule ? [] : prev.schedule,
      orgs: willDropOrgs ? [] : prev.orgs,
      prizes: willDropPrizes ? [] : prev.prizes,
      faqs: willDropFaqs ? [] : prev.faqs,
      // Empty rows of the old type's ready-made set; dated ones stay.
      keyDates: prev.keyDates.filter((row) => row.date),
    }));
  }

  function toggleTopic(slug: string) {
    setForm((prev) => {
      if (prev.topics.includes(slug)) return { ...prev, topics: prev.topics.filter((t) => t !== slug) };
      if (prev.topics.length >= 3) return prev;
      return { ...prev, topics: [...prev.topics, slug] };
    });
  }

  // FR-SUB-4: the widget's container mounts and unmounts with the form (the type picker replaces
  // it), so render on every mount and remove on unmount; a ref callback sees both. Stable between
  // renders (a new callback would remove and re-render the widget on every keystroke); it changes
  // once, when the script finishes loading, which renders the widget into the existing container.
  const turnstileContainer = useCallback((el: HTMLDivElement | null) => {
    const api = turnstileApi();
    if (!el || !api || !siteKey || !turnstileLoaded) return;
    widgetId.current = api.render(el, {
      sitekey: siteKey,
      size: "flexible",
      callback: (token: string) => setTurnstileToken(token),
      "expired-callback": () => setTurnstileToken(""),
      "error-callback": () => setTurnstileToken(""),
    });
    return () => {
      if (widgetId.current) api.remove(widgetId.current);
      widgetId.current = null;
      setTurnstileToken("");
    };
  }, [siteKey, turnstileLoaded]);

  // A token is single-use: once the Server Action has sent it to siteverify, a retry needs a new one.
  function resetTurnstile() {
    setTurnstileToken("");
    if (widgetId.current) turnstileApi()?.reset(widgetId.current);
  }

  function save() {
    if (pending || coverUploading || !turnstileToken) return;
    if (!form.topics.length) {
      setError(explainEventError({ field: "topics", error: messages.errors.invalidInput }));
      return;
    }
    const price = priceInLkr(form.pricing);
    if (price === undefined) {
      setError(explainEventError({ field: "price_lkr", error: messages.errors.invalidInput }));
      return;
    }
    setPending(true);
    setError(null);
    startTransition(async () => {
      const people: PersonInput[] = showPeople
        ? form.people
            .filter((p) => p.name.trim())
            .map((p) => ({
              id: p.id,
              name: p.name,
              role: p.role,
              title: p.title,
              photo_path: p.photo_path,
              link_url: p.link_url,
              consent: p.consent,
            }))
        : [];
      const schedule: ScheduleItemInput[] = showSchedule
        ? form.schedule
            .filter((s) => s.title.trim() && s.starts_at)
            .map((s) => ({
              starts_at: fromSltInputValue(s.starts_at),
              ends_at: fromSltInputValue(s.ends_at ?? ""),
              title: s.title,
              description: s.description,
              track: s.track,
              person_ids: s.person_ids,
            }))
        : [];
      const orgs: OrgInput[] = showOrgs
        ? form.orgs
            .filter((o) => o.name.trim())
            .map((o) => ({
              ...o,
              slot_starts_at: fromSltInputValue(o.slot_starts_at ?? ""),
            }))
        : [];
      const prizes: PrizeInput[] = showPrizes ? form.prizes.filter((p) => p.place_label.trim()) : [];
      const faqs: FaqInput[] = showFaqs ? form.faqs.filter((q) => q.question.trim()) : [];
      const details = { ...form.details };
      if (typeof details.submission_deadline === "string" && details.submission_deadline) {
        details.submission_deadline = fromSltInputValue(details.submission_deadline);
      }

      const r = await submitEventAction({
        type: form.type,
        subtype: form.subtype,
        topics: form.topics,
        title: form.title,
        summary: form.summary,
        description_md: form.description_md,
        starts_at: fromSltInputValue(form.starts_at),
        ends_at: fromSltInputValue(form.ends_at),
        mode: form.mode,
        venue_name: form.mode === "online" ? "" : form.venue_name,
        address: form.mode === "online" ? "" : form.address,
        city: form.mode === "online" ? "" : form.city,
        online_url: form.mode === "in_person" ? "" : form.online_url,
        registration_mode: form.registration_mode,
        registration_url: form.registration_mode === "url" ? form.registration_url : "",
        photo_album_url: form.photo_album_url,
        social_links: form.social_links,
        cover_path: form.cover_path,
        host_page_id: form.host === "me" ? null : form.host,
        host_institution_id: form.host_institution_id || null,
        price_lkr: price,
        capacity: form.capacity === "" ? null : Number(form.capacity),
        tags: form.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        details,
        submitter_note: form.submitter_note,
        people,
        schedule,
        orgs,
        prizes,
        faqs,
        key_dates: keyDatesFromDraft(form.keyDates, fromSltInputValue(form.ends_at)),
        turnstileToken,
      }).catch(() => ({ ok: false as const, error: messages.eventValidation.retry }));
      setPending(false);
      if (!r.ok) {
        setError(explainEventError(r));
        resetTurnstile();
        return;
      }
      storeDraft(storageKey, null);
      setResult({
        // FR-EVT-4: a pending event has no public page yet; its submitter sees the preview.
        href: r.status === "approved" ? eventPath(r.slug) : eventPreviewPath(r.slug),
        editHref: eventEditPath(r.slug),
        pending: r.status === "pending",
        failedSections: r.failedSections ?? [],
      });
      router.refresh();
    });
  }

  if (result) {
    return (
      <div role="status" tabIndex={-1} ref={(node) => node?.focus()} className="card flex flex-col gap-3">
        <p className="text-lg font-semibold text-fg">
          {result.pending ? f.submittedPending : f.submittedPublished}
        </p>
        <p className="text-sm text-fg-muted">{result.pending ? f.pendingHelp : f.publishedHelp}</p>
        {result.failedSections.length > 0 && (
          <p className="text-sm text-warning">
            {f.sectionsWarning(result.failedSections.join(", "))}
            {result.failedSections.some(label => label !== f.noteLabel) && (
              <>{" "}<a className="underline" href={result.editHref}>{f.editSections}</a></>
            )}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <a href={result.href} className="btn-primary">
            {result.pending ? f.preview : f.viewEvent}
          </a>
          <Link href="/me/submissions" prefetch={false} className="btn-secondary">
            {f.viewSubmissions}
          </Link>
        </div>
      </div>
    );
  }

  if (!form.type) {
    return (
      <>
      {draft && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line-gold p-4" aria-labelledby="submit-draft">
          <div className="min-w-0">
            <h2 id="submit-draft" className="text-sm font-medium text-fg">{f.draftHeading}</h2>
            <p className="text-sm text-fg-muted [overflow-wrap:anywhere]">
              {f.draftSaved(draft.form.title.trim() || f.draftUntitled, formatEventDateTimeSlt(new Date(draft.savedAt).toISOString()))}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn-primary" onClick={continueDraft}>{f.draftContinue}</button>
            <button type="button" className="btn-secondary" onClick={discardDraft}>{f.draftDiscard}</button>
          </div>
        </section>
      )}
      <fieldset className="submit-type-picker">
        <legend className="submit-type-legend">{f.typePickerLabel}</legend>
          <div className="submit-type-grid">
            {lookups.eventTypes.map((t) => (
              <button
                key={t.slug}
                type="button"
                className="card submit-type-option hover:border-line-gold"
                onClick={() => pickType(t.slug)}
              >
                {t.name}
              </button>
            ))}
          </div>
      </fieldset>
      </>
    );
  }

  return (
    <form
      className="card event-form flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="flex items-center justify-between">
        <p className="text-lg font-semibold text-gold-200">{selectedType?.name}</p>
        <button type="button" className="submit-change-type" disabled={pending || coverUploading} onClick={() => pickType("")}>
          {f.changeType}
        </button>
      </div>
      <p className="-mt-3 text-sm text-fg-muted">{f.draftAutosave}</p>
      {uploadsDropped && <p role="status" className="text-sm text-warning">{f.draftUploadsDropped}</p>}

      <SubmissionHeading step={1} />
      {subtypesForType.length > 0 && (
        <Field id="subtype" label={f.subtype}>
          <select id="subtype" className="input" value={form.subtype} onChange={(e) => set("subtype", e.target.value)}>
            <option value="">{f.subtypeNone}</option>
            {subtypesForType.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
      )}

      <Field id="title" label={f.title}>
        <input
          id="title"
          className="input"
          value={form.title}
          minLength={5}
          maxLength={120}
          required
          onChange={(e) => set("title", e.target.value)}
        />
      </Field>
      <EventWebsiteField value={form.social_links} onChange={(links) => set("social_links", links)} />
      <TextAreaField
        id="summary"
        label={f.summary}
        help={messages.submit.summaryHelp}
        className="min-h-24"
        value={form.summary}
        minLength={20}
        maxLength={300}
        required
        onChange={(value) => set("summary", value)}
      />
      <TextAreaField
        id="description"
        label={f.description}
        help={f.descriptionHelp}
        className="min-h-48"
        value={form.description_md}
        maxLength={10000}
        onChange={(value) => set("description_md", value)}
      />

      <Field id="cover" label={f.coverLabel} help={f.coverHelp}>
        <CoverField userId={userId} value={form.cover_path} onChange={(path) => set("cover_path", path)} onUploadingChange={setCoverUploading} />
      </Field>

      <fieldset>
        <legend className="text-sm font-semibold text-fg">{f.topics}</legend>
        <div className="flex flex-wrap gap-2">
          {lookups.topics.map((t, index) => (
            <label key={t.slug} className="chip flex items-center gap-1.5">
              <input id={index === 0 ? "topics" : undefined} type="checkbox" checked={form.topics.includes(t.slug)} onChange={() => toggleTopic(t.slug)} />
              {t.name}
            </label>
          ))}
        </div>
        <p className="text-xs text-fg-subtle">{f.topicsHelp}</p>
      </fieldset>

      {lookups.myPages.length > 0 && (
        <Field id="host" label={f.hostLabel}>
          <select id="host" className="input" value={form.host} onChange={(e) => set("host", e.target.value)}>
            {allowJustMe && <option value="me">{f.hostJustMe}</option>}
            {lookups.myPages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      )}

      <Field id="host_institution_id" label={f.hostInstitution} help={f.hostInstitutionHelp}>
        <select
          id="host_institution_id"
          className="input"
          value={form.host_institution_id}
          onChange={(e) => set("host_institution_id", e.target.value)}
        >
          <option value="">{f.hostInstitutionNone}</option>
          {lookups.institutions.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
      </Field>

      <SubmissionHeading step={2} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="starts_at" label={f.starts}>
          <div className="datetime-field">
          <input
            id="starts_at"
            type="datetime-local"
            className={`input datetime-input${form.starts_at ? "" : " datetime-empty"}`}
            value={form.starts_at}
            required
            onChange={(e) => set("starts_at", e.target.value)}
          />
          {!form.starts_at && <span className="datetime-placeholder" aria-hidden="true">{f.dateTimePlaceholder}</span>}
          </div>
        </Field>
        <Field id="ends_at" label={f.ends}>
          <div className="datetime-field">
          <input
            id="ends_at"
            type="datetime-local"
            className={`input datetime-input${form.ends_at ? "" : " datetime-empty"}`}
            value={form.ends_at}
            required
            onChange={(e) => set("ends_at", e.target.value)}
          />
          {!form.ends_at && <span className="datetime-placeholder" aria-hidden="true">{f.dateTimePlaceholder}</span>}
          </div>
        </Field>
      </div>

      <KeyDatesEditor
        type={form.type}
        rows={form.keyDates}
        onChange={(rows) => set("keyDates", rows)}
        startsAt={form.starts_at}
        endsAt={form.ends_at}
      />

      <Field id="mode" label={f.mode}>
        <select id="mode" className="input" value={form.mode} onChange={(e) => set("mode", e.target.value as FormState["mode"])}>
          <option value="in_person">{f.modeInPerson}</option>
          <option value="online">{f.modeOnline}</option>
          <option value="hybrid">{f.modeHybrid}</option>
        </select>
      </Field>
      {form.mode !== "online" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="venue_name" label={f.venueName}>
            <input id="venue_name" required className="input" value={form.venue_name} maxLength={120} onChange={(e) => set("venue_name", e.target.value)} />
          </Field>
          <Field id="city" label={f.city} help={f.cityHelp}>
            <select id="city" required className="input" value={form.city} onChange={(e) => set("city", e.target.value)}>
              <option value="">—</option>
              {lookups.cities.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="min-w-0 sm:col-span-2">
            <Field id="address" label={f.address}>
              <input id="address" className="input" value={form.address} maxLength={300} onChange={(e) => set("address", e.target.value)} />
            </Field>
          </div>
        </div>
      )}
      {form.mode !== "in_person" && (
        <Field id="online_url" label={f.onlineUrl} help={f.onlineUrlHelp}>
          <UrlInput id="online_url" value={form.online_url} onChange={(url) => set("online_url", url)} />
        </Field>
      )}

      <SubmissionHeading step={3} />
      <Field id="registration_mode" label={f.registrationMode}>
        <select
          id="registration_mode"
          className="input"
          value={form.registration_mode}
          onChange={(e) => set("registration_mode", e.target.value as FormState["registration_mode"])}
        >
          <option value="url">{f.registrationModeUrl}</option>
          <option value="none">{f.registrationModeNone}</option>
        </select>
      </Field>
      {form.registration_mode === "url" && (
        <RegistrationUrlField value={form.registration_url} onChange={(url) => set("registration_url", url)} website={form.social_links.website} />
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <PriceField value={form.pricing} onChange={value => set("pricing", value)} />
        <Field id="capacity" label={f.capacity}>
          <input id="capacity" type="number" min={1} max={100000} className="input" value={form.capacity} onChange={(e) => set("capacity", e.target.value)} />
        </Field>
      </div>
      <SubmissionHeading step={4} />
      {(form.type === "hackathons" || form.type === "career-fairs") && (
        <p className="text-xs text-fg-muted" role="note">
          {form.type === "hackathons" ? f.hackathonDetailsHelp : f.careerFairDetailsHelp}
        </p>
      )}

      {/* Optional sections stay folded so the required fields read as one short form. A field that
          fails validation inside a closed <details> can't be focused, so open it when one does. */}
      <details
        className="rounded-xl border border-line p-4"
        open={hasDetails}
        onInvalidCapture={(e) => { e.currentTarget.open = true; }}
      >
        <summary className="cursor-pointer font-medium text-fg">{f.moreDetails}</summary>
        <p className="mt-1 text-sm text-fg-muted">{f.moreDetailsHelp(optionalSections)}</p>
        <div className="mt-5 grid min-w-0 gap-5">
          <DetailsEditor
            type={form.type}
            subtype={form.subtype}
            details={form.details}
            onChange={(d) => set("details", d)}
            sectionLabel={f.detailsSectionTitle}
            sectionHelp={f.detailsSectionHelp}
          />

          {showPeople && (
            <PeopleEditor
              people={form.people}
              onChange={(p) => set("people", p)}
              sectionLabel={selectedType?.sectionLabels.people ?? f.peopleSectionTitle}
              sectionHelp={f.peopleHelp}
              userId={userId}
            />
          )}

          {showSchedule && (
            <ScheduleEditor
              schedule={form.schedule}
              onChange={(s) => set("schedule", s)}
              sectionLabel={selectedType?.sectionLabels.schedule ?? f.scheduleSectionTitle}
              sectionHelp={f.scheduleHelp}
              peopleOptions={form.people.map((p, i) => ({ id: p.id ?? String(i), name: p.name }))}
            />
          )}

          {showOrgs && (
            <OrgsEditor
              orgs={form.orgs}
              onChange={(o) => set("orgs", o)}
              sectionLabel={selectedType?.sectionLabels.orgs ?? f.orgsSectionTitle}
              sectionHelp={f.orgsHelp}
              userId={userId}
            />
          )}

          {showPrizes && (
            <PrizesEditor
              prizes={form.prizes}
              onChange={(p) => set("prizes", p)}
              sectionLabel={selectedType?.sectionLabels.prizes ?? f.prizesSectionTitle}
              sectionHelp={f.prizesHelp}
            />
          )}

          {showFaqs && (
            <FaqsEditor
              faqs={form.faqs}
              onChange={(q) => set("faqs", q)}
              sectionLabel={selectedType?.sectionLabels.faq ?? f.faqsSectionTitle}
              sectionHelp={f.faqsHelp}
            />
          )}

          <Field id="photo_album_url" label={f.photoAlbumUrl} help={f.photoAlbumUrlHelp}>
            <UrlInput id="photo_album_url" value={form.photo_album_url} onChange={(url) => set("photo_album_url", url)} />
          </Field>
          <Field id="tags" label={f.tags} help={f.tagsHelp}>
            <input id="tags" className="input" value={form.tags} onChange={(e) => set("tags", e.target.value)} />
          </Field>
        </div>
      </details>

      <SubmissionHeading step={5} />
      <p className="-mt-3 text-sm text-fg-muted">{messages.eventSocial.help}</p>
      <SocialLinksFields value={form.social_links} onChange={(links) => set("social_links", links)} />

      <SubmissionHeading step={6} />
      <SubmissionReview form={form} />
      <TextAreaField
        id="submitter_note"
        label={f.noteLabel}
        help={f.noteHelp}
        value={form.submitter_note}
        maxLength={1000}
        onChange={(value) => set("submitter_note", value)}
      />

      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => setTurnstileLoaded(true)}
      />
      {siteKey ? (
        <div ref={turnstileContainer} />
      ) : (
        <p role="alert" className="text-sm text-danger">
          {f.turnstileMissing}
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <button type="submit" className="btn-primary self-start" disabled={pending || coverUploading || !turnstileToken}>
        {pending ? f.submitting : f.submit}
      </button>
    </form>
  );
}
