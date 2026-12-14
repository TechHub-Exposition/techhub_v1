"use client";
import Script from "next/script";
import { useRouter } from "next/navigation";
import { startTransition, useCallback, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { publicEnv } from "@/lib/env";
import { explainEventError } from "./event-form-error";
import { messages } from "@/lib/messages/en";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { submitEventAction } from "./actions";
import {
  processCoverImage,
  CoverImageError,
  type CoverImageErrorReason,
} from "./cover-image";
import { eventEditPath, eventPath, eventPreviewPath } from "./paths";
import type { FaqInput, OrgInput, PersonInput, PrizeInput, ScheduleItemInput } from "./schemas";
import { fromSltInputValue } from "./slt-datetime";
import type { SubmitFormLookups } from "./submit-queries";
import { PeopleEditor } from "./people-editor";
import { ScheduleEditor } from "./schedule-editor";
import { OrgsEditor } from "./orgs-editor";
import { PrizesEditor } from "./prizes-editor";
import { FaqsEditor } from "./faqs-editor";
import { DetailsEditor } from "./details-editor";

const f = messages.submit;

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
  host: string; // "me" or a page id
  host_institution_id: string;
  cover_path: string;
  price_lkr: string;
  capacity: string;
  tags: string;
  submitter_note: string;
  people: PersonInput[];
  schedule: ScheduleItemInput[];
  orgs: OrgInput[];
  prizes: PrizeInput[];
  faqs: FaqInput[];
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
  host: "me",
  host_institution_id: "",
  cover_path: "",
  price_lkr: "",
  capacity: "",
  tags: "",
  submitter_note: "",
  people: [],
  schedule: [],
  orgs: [],
  prizes: [],
  faqs: [],
  details: {},
};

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
  const [form, setForm] = useState<FormState>(() => ({
    ...initialState,
    host: initialPageId ?? (allowJustMe ? "me" : (lookups.myPages[0]?.id ?? "me")),
  }));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ href: string; editHref: string; pending: boolean; warning: boolean } | null>(null);
  const [coverUploading, setCoverUploading] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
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
    }));
  }

  function toggleTopic(slug: string) {
    setForm((prev) => {
      if (prev.topics.includes(slug)) return { ...prev, topics: prev.topics.filter((t) => t !== slug) };
      if (prev.topics.length >= 3) return prev;
      return { ...prev, topics: [...prev.topics, slug] };
    });
  }

  function coverErrorMessage(reason: CoverImageErrorReason): string {
    switch (reason) {
      case "wrong_type":
        return f.coverWrongType;
      case "too_large_input":
        return f.coverTooLarge;
      // too_large_output (still > 2 MiB at q=0.65) falls through to coverProcessFailed
      // because coverTooLarge refers to the 20 MB input limit.
      default:
        return f.coverProcessFailed;
    }
  }

  async function handleCoverChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setCoverError(null);
    setCoverUploading(true);
    try {
      const processed = await processCoverImage(file);
      const path = `${userId}/${crypto.randomUUID()}.webp`;
      const { error: uploadError } = await createBrowserSupabase()
        .storage.from("event-covers")
        .upload(path, processed, { contentType: "image/webp" });
      if (uploadError) {
        setCoverError(f.coverUploadFailed);
        return;
      }
      set("cover_path", `event-covers/${path}`);
    } catch (err) {
      if (err instanceof CoverImageError) {
        setCoverError(coverErrorMessage(err.reason));
      } else {
        setCoverError(f.coverUploadFailed);
      }
    } finally {
      setCoverUploading(false);
    }
  }

  function removeCover() {
    set("cover_path", "");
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
        cover_path: form.cover_path,
        host_page_id: form.host === "me" ? null : form.host,
        host_institution_id: form.host_institution_id || null,
        price_lkr: form.price_lkr === "" ? null : Number(form.price_lkr),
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
        turnstileToken,
      }).catch(() => ({ ok: false as const, error: messages.eventValidation.retry }));
      setPending(false);
      if (!r.ok) {
        setError(explainEventError(r));
        resetTurnstile();
        return;
      }
      setResult({
        // FR-EVT-4: a pending event has no public page yet; its submitter sees the preview.
        href: r.status === "approved" ? eventPath(r.slug) : eventPreviewPath(r.slug),
        editHref: eventEditPath(r.slug),
        pending: r.status === "pending",
        warning: Boolean(r.sectionsWarning),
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
        {result.warning && (
          <p className="text-sm text-warning">
            {f.sectionsWarning} <a className="underline" href={result.editHref}>{f.editSections}</a>
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <a href={result.href} className="btn-primary">
            {result.pending ? f.preview : f.viewEvent}
          </a>
          <a href="/me/submissions" className="btn-secondary">
            {f.viewSubmissions}
          </a>
        </div>
      </div>
    );
  }

  if (!form.type) {
    return (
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
      <Field id="summary" label={f.summary} help={f.summaryHelp}>
        <textarea
          id="summary"
          className="input min-h-20"
          value={form.summary}
          minLength={20}
          maxLength={300}
          required
          onChange={(e) => set("summary", e.target.value)}
        />
        <p className="text-xs text-fg-subtle">{f.originalContentWarning}</p>
      </Field>
      <Field id="description" label={f.description} help={f.descriptionHelp}>
        <textarea
          id="description"
          className="input min-h-32"
          value={form.description_md}
          maxLength={10000}
          onChange={(e) => set("description_md", e.target.value)}
        />
      </Field>

      {(form.type === "hackathons" || form.type === "career-fairs") && (
        <p className="text-xs text-fg-muted" role="note">
          {form.type === "hackathons" ? f.hackathonDetailsHelp : f.careerFairDetailsHelp}
        </p>
      )}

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
          <input id="online_url" type="url" pattern="https://.+" className="input" value={form.online_url} onChange={(e) => set("online_url", e.target.value)} />
        </Field>
      )}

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
        <Field id="registration_url" label={f.registrationUrl}>
          <input id="registration_url" required type="url" pattern="https://.+" className="input" value={form.registration_url} onChange={(e) => set("registration_url", e.target.value)} />
        </Field>
      )}

      <fieldset>
        <legend className="text-sm font-semibold text-fg">{f.topics}</legend>
        <div className="flex flex-wrap justify-center gap-2">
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

      <Field id="cover" label={f.coverLabel} help={f.coverHelp}>
        {form.cover_path ? (
          <div className="flex items-center gap-3">
            <p className="text-sm text-success">{f.coverUploaded}</p>
            <button type="button" className="nav-link !px-0" onClick={removeCover}>
              {f.coverRemove}
            </button>
          </div>
        ) : (
          <input
            id="cover"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="input"
            onChange={handleCoverChange}
            disabled={coverUploading}
          />
        )}
        {coverUploading && <p className="text-xs text-fg-muted">{f.coverUploading}</p>}
        {coverError && (
          <p role="alert" className="text-xs text-danger">
            {coverError}
          </p>
        )}
      </Field>

      <Field id="photo_album_url" label={f.photoAlbumUrl} help={f.photoAlbumUrlHelp}>
        <input id="photo_album_url" type="url" pattern="https://.+" className="input" value={form.photo_album_url} onChange={(e) => set("photo_album_url", e.target.value)} />
      </Field>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="price_lkr" label={f.price} help={f.priceHelp}>
          <input id="price_lkr" type="number" min={0} className="input" value={form.price_lkr} onChange={(e) => set("price_lkr", e.target.value)} />
        </Field>
        <Field id="capacity" label={f.capacity}>
          <input id="capacity" type="number" min={1} max={100000} className="input" value={form.capacity} onChange={(e) => set("capacity", e.target.value)} />
        </Field>
      </div>
      <Field id="tags" label={f.tags} help={f.tagsHelp}>
        <input id="tags" className="input" value={form.tags} onChange={(e) => set("tags", e.target.value)} />
      </Field>
      <Field id="submitter_note" label={f.noteLabel} help={f.noteHelp}>
        <textarea id="submitter_note" className="input min-h-16" maxLength={1000} value={form.submitter_note} onChange={(e) => set("submitter_note", e.target.value)} />
      </Field>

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
