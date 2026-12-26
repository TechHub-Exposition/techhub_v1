"use client";
import { useRouter } from "next/navigation";
import { startTransition, useState, type ReactNode } from "react";
import { PriceField, pricingFromLkr, priceInLkr, type Pricing } from "./price-field";
import { explainEventError } from "./event-form-error";
import { messages } from "@/lib/messages/en";
import { cancelEventAction, editEventAction } from "./actions";
import type { LookupOption } from "./submit-queries";
import type { EventDetail } from "./queries";
import { fromSltInputValue, toSltInputValue } from "./slt-datetime";
import { PeopleEditor } from "./people-editor";
import { ScheduleEditor } from "./schedule-editor";
import { OrgsEditor } from "./orgs-editor";
import { PrizesEditor } from "./prizes-editor";
import { FaqsEditor } from "./faqs-editor";
import { DetailsEditor } from "./details-editor";
import { KeyDatesEditor } from "./key-dates-editor";
import { keyDatesFromDraft, keyDatesToDraft, type KeyDateDraft } from "./key-dates";
import { CoverField } from "./cover-field";
import { SocialLinksFields, type SocialLinksFormValue } from "./social-links-fields";
import type { FaqInput, OrgInput, PersonInput, PrizeInput, ScheduleItemInput } from "./schemas";

const f = messages.eventEdit;

/** Small local field wrapper; events can't import identity's (module boundaries, UI-1). */
function Field({ id, label, help, children }: { id: string; label: string; help?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-fg">
        {label}
      </label>
      {children}
      {help && <p className="text-xs text-fg-muted">{help}</p>}
    </div>
  );
}

type FormState = {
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
  social_links: SocialLinksFormValue;
  cover_path: string;
  pricing: Pricing;
  capacity: string;
  tags: string;
  people: PersonInput[];
  schedule: ScheduleItemInput[];
  orgs: OrgInput[];
  prizes: PrizeInput[];
  faqs: FaqInput[];
  keyDates: KeyDateDraft[];
  details: Record<string, unknown>;
};

function initialState(event: EventDetail): FormState {
  const people: PersonInput[] = (event.people ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    role: p.role as PersonInput["role"],
    title: p.title ?? "",
    photo_path: p.photo_path ?? "",
    link_url: p.link_url ?? "",
    consent: true, // existing people already consented
  }));
  const schedule: ScheduleItemInput[] = (event.schedule ?? []).map((s) => ({
    id: s.id,
    starts_at: toSltInputValue(s.starts_at),
    ends_at: s.ends_at ? toSltInputValue(s.ends_at) : "",
    title: s.title,
    description: s.description ?? "",
    track: s.track ?? "",
    person_ids: s.person_ids ?? [],
  }));
  const orgs: OrgInput[] = (event.orgs ?? []).map((o) => ({
    id: o.id,
    name: o.name,
    kind: o.kind,
    tier_label: o.tier_label ?? "",
    logo_path: o.logo_path ?? "",
    link_url: o.link_url ?? "",
    booth: o.booth ?? "",
    slot_starts_at: o.slot_starts_at ? toSltInputValue(o.slot_starts_at) : "",
  }));
  const prizes: PrizeInput[] = (event.prizes ?? []).map((p) => ({
    id: p.id,
    place_label: p.place_label,
    amount_lkr: p.amount_lkr,
    description: p.description ?? "",
  }));
  const faqs: FaqInput[] = (event.faqs ?? []).map((q) => ({
    id: q.id,
    kind: q.kind,
    question: q.question,
    answer: q.answer ?? "",
  }));
  const details: Record<string, unknown> = { ...(event.details ?? {}) };
  if (typeof details.submission_deadline === "string" && details.submission_deadline) {
    details.submission_deadline = toSltInputValue(details.submission_deadline);
  }
  return {
    title: event.title,
    summary: event.summary,
    description_md: event.descriptionMd ?? "",
    starts_at: toSltInputValue(event.startsAt),
    ends_at: toSltInputValue(event.endsAt),
    mode: event.mode,
    venue_name: event.venueName ?? "",
    address: event.address ?? "",
    city: event.city ?? "",
    online_url: event.onlineUrl ?? "",
    registration_mode: event.registrationMode,
    registration_url: event.registrationUrl ?? "",
    photo_album_url: event.photoAlbumUrl ?? "",
    social_links: { ...event.socialLinks },
    cover_path: event.coverPath ?? "",
    pricing: pricingFromLkr(event.priceLkr),
    capacity: event.capacity === null ? "" : String(event.capacity),
    tags: event.tags.join(", "),
    people,
    schedule,
    orgs,
    prizes,
    faqs,
    keyDates: keyDatesToDraft(event.keyDates ?? []),
    details,
  };
}

/**
 * FR-SUB-8, -9 (#30): the owner's (or an admin's) edit form and cancel button. `userId` is the
 * editor, whose own Storage folder a new cover is uploaded to (FR-SUB-6).
 */
export function EventEditForm({ event, cities, userId }: { event: EventDetail; cities: LookupOption[]; userId: string }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(() => initialState(event));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelled, setCancelled] = useState(Boolean(event.cancelledAt));
  const [coverUploading, setCoverUploading] = useState(false);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function save() {
    if (pending || cancelling || cancelled || coverUploading) return;
    setCancelError(null);
    const price = priceInLkr(form.pricing);
    if (price === undefined) {
      setError(explainEventError({ field: "price_lkr", error: messages.errors.invalidInput }));
      return;
    }
    setPending(true);
    setError(null);
    setNotice(null);
    startTransition(async () => {
      // <input type="datetime-local"> only round-trips to the minute, so an untouched field must
      // send the original full-precision timestamp back rather than a truncated one - otherwise
      // every save looks like a schedule change and wrongly triggers re-review (FR-SUB-8).
      const startsAt =
        form.starts_at === toSltInputValue(event.startsAt) ? event.startsAt : fromSltInputValue(form.starts_at);
      const endsAt =
        form.ends_at === toSltInputValue(event.endsAt) ? event.endsAt : fromSltInputValue(form.ends_at);
      const origScheduleById = new Map((event.schedule ?? []).map((s) => [s.id, s]));
      const origOrgById = new Map((event.orgs ?? []).map((o) => [o.id, o]));
      const people: PersonInput[] = form.people
        .filter((p) => p.name.trim())
        .map((p) => ({
          id: p.id,
          name: p.name,
          role: p.role,
          title: p.title,
          photo_path: p.photo_path,
          link_url: p.link_url,
          consent: p.consent,
        }));
      const schedule: ScheduleItemInput[] = form.schedule
        .filter((s) => s.title.trim() && s.starts_at)
        .map((s) => {
          const orig = s.id ? origScheduleById.get(s.id) : undefined;
          const starts_at =
            orig && s.starts_at === toSltInputValue(orig.starts_at)
              ? orig.starts_at
              : fromSltInputValue(s.starts_at);
          const ends_at =
            orig?.ends_at && s.ends_at === toSltInputValue(orig.ends_at)
              ? orig.ends_at
              : fromSltInputValue(s.ends_at ?? "");
          return {
            id: s.id,
            starts_at,
            ends_at,
            title: s.title,
            description: s.description,
            track: s.track,
            person_ids: s.person_ids,
          };
        });
      const orgs: OrgInput[] = form.orgs
        .filter((o) => o.name.trim())
        .map((o) => {
          const orig = o.id ? origOrgById.get(o.id) : undefined;
          const slot_starts_at =
            orig?.slot_starts_at && o.slot_starts_at === toSltInputValue(orig.slot_starts_at)
              ? orig.slot_starts_at
              : fromSltInputValue(o.slot_starts_at ?? "");
          return { ...o, slot_starts_at };
        });
      const prizes: PrizeInput[] = form.prizes.filter((p) => p.place_label.trim());
      const faqs: FaqInput[] = form.faqs.filter((q) => q.question.trim());
      const details = { ...form.details };
      const origDeadline = event.details?.submission_deadline;
      if (typeof details.submission_deadline === "string" && details.submission_deadline) {
        details.submission_deadline =
          typeof origDeadline === "string" &&
          details.submission_deadline === toSltInputValue(origDeadline)
            ? origDeadline
            : fromSltInputValue(details.submission_deadline);
      }
      const result = await editEventAction({
        eventId: event.id,
        title: form.title,
        summary: form.summary,
        description_md: form.description_md,
        starts_at: startsAt,
        ends_at: endsAt,
        mode: form.mode,
        // Omit already-hidden fields on unrelated edits. Clear them when changing format.
        ...(form.mode !== "online"
          ? { venue_name: form.venue_name, address: form.address, city: form.city }
          : event.mode !== "online" ? { venue_name: "", address: "", city: "" } : {}),
        ...(form.mode !== "in_person"
          ? { online_url: form.online_url }
          : event.mode !== "in_person" ? { online_url: "" } : {}),
        registration_mode: form.registration_mode,
        registration_url: form.registration_mode === "url" ? form.registration_url : "",
        photo_album_url: form.photo_album_url,
        social_links: form.social_links,
        // Only when changed: a cover change sends an approved event back to review (FR-SUB-8).
        ...(form.cover_path !== (event.coverPath ?? "") ? { cover_path: form.cover_path } : {}),
        price_lkr: price,
        capacity: form.capacity === "" ? null : Number(form.capacity),
        tags: form.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        details,
        people,
        schedule,
        orgs,
        prizes,
        faqs,
        key_dates: keyDatesFromDraft(form.keyDates, startsAt),
      }).catch(() => ({ ok: false as const, error: messages.eventValidation.retry }));
      setPending(false);
      if (!result.ok) {
        setError(explainEventError(result));
        return;
      }
      // Before first approval the database can change the slug on a title/date edit.
      // Refreshing the old URL would open a missing page.
      if (result.slug !== event.slug) {
        router.replace("/me/submissions");
        return;
      }
      setNotice(result.status === "pending" ? f.reReviewNotice : f.saved);
      router.refresh();
    });
  }

  function cancelEvent() {
    if (pending || cancelling || cancelled || !window.confirm(f.cancelConfirm)) return;
    setNotice(null);
    setCancelError(null);
    setCancelling(true);
    setError(null);
    startTransition(async () => {
      const result = await cancelEventAction({ eventId: event.id }).catch(() => null);
      setCancelling(false);
      if (!result?.ok) {
        setCancelError(result?.error ?? messages.errors.generic);
        return;
      }
      setCancelled(true);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <form
        className="card event-form flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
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
        <Field id="summary" label={f.summary}>
          <textarea
            id="summary"
            className="input min-h-20"
            value={form.summary}
            minLength={20}
            maxLength={300}
            required
            onChange={(e) => set("summary", e.target.value)}
          />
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
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="starts_at" label={f.starts}>
            <input
              id="starts_at"
              type="datetime-local"
              className="input"
              value={form.starts_at}
              required
              onChange={(e) => set("starts_at", e.target.value)}
            />
          </Field>
          <Field id="ends_at" label={f.ends}>
            <input
              id="ends_at"
              type="datetime-local"
              className="input"
              value={form.ends_at}
              required
              onChange={(e) => set("ends_at", e.target.value)}
            />
          </Field>
        </div>
        <KeyDatesEditor
          type={event.type}
          rows={form.keyDates}
          onChange={(rows) => set("keyDates", rows)}
          startsAt={form.starts_at}
          endsAt={form.ends_at}
        />
        <Field id="mode" label={f.mode}>
          <select
            id="mode"
            className="input"
            value={form.mode}
            onChange={(e) => set("mode", e.target.value as FormState["mode"])}
          >
            <option value="in_person">{f.modeInPerson}</option>
            <option value="online">{f.modeOnline}</option>
            <option value="hybrid">{f.modeHybrid}</option>
          </select>
        </Field>
        {form.mode !== "online" && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="venue_name" label={f.venueName}>
              <input
                id="venue_name" required
                className="input"
                value={form.venue_name}
                maxLength={120}
                onChange={(e) => set("venue_name", e.target.value)}
              />
            </Field>
            <Field id="city" label={f.city} help={f.cityHelp}>
              <select id="city" required className="input" value={form.city} onChange={(e) => set("city", e.target.value)}>
                <option value="">—</option>
                {event.city && !cities.some((city) => city.slug === event.city) && (
                  <option value={event.city}>{event.city}</option>
                )}
                {cities.map((city) => <option key={city.slug} value={city.slug}>{city.name}</option>)}
              </select>
            </Field>
            <Field id="address" label={f.address}>
              <input
                id="address"
                className="input"
                value={form.address}
                maxLength={300}
                onChange={(e) => set("address", e.target.value)}
              />
            </Field>
          </div>
        )}
        {form.mode !== "in_person" && (
          <Field id="online_url" label={f.onlineUrl}>
            <input
              id="online_url"
              type="url" pattern="https://.+"
              className="input"
              value={form.online_url}
              onChange={(e) => set("online_url", e.target.value)}
            />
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
            <input
              id="registration_url" required
              type="url" pattern="https://.+"
              className="input"
              value={form.registration_url}
              onChange={(e) => set("registration_url", e.target.value)}
            />
          </Field>
        )}
        <Field id="cover" label={f.cover} help={f.coverHelp}>
          <CoverField userId={userId} value={form.cover_path} onChange={(path) => set("cover_path", path)} onUploadingChange={setCoverUploading} />
        </Field>
        <Field id="photo_album_url" label={f.photoAlbumUrl}>
          <input
            id="photo_album_url"
            type="url" pattern="https://.+"
            className="input"
            value={form.photo_album_url}
            onChange={(e) => set("photo_album_url", e.target.value)}
          />
        </Field>
        <SocialLinksFields value={form.social_links} onChange={(links) => set("social_links", links)} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <PriceField value={form.pricing} onChange={value => set("pricing", value)} />
          <Field id="capacity" label={f.capacity}>
            <input
              id="capacity"
              type="number"
              min={1}
              max={100000}
              className="input"
              value={form.capacity}
              onChange={(e) => set("capacity", e.target.value)}
            />
          </Field>
        </div>
        <Field id="tags" label={f.tags} help={f.tagsHelp}>
          <input id="tags" className="input" value={form.tags} onChange={(e) => set("tags", e.target.value)} />
        </Field>

        <DetailsEditor
          type={event.type}
          subtype={event.subtype ?? ""}
          details={form.details}
          onChange={(d) => set("details", d)}
          sectionLabel={f.detailsSectionTitle}
          sectionHelp={f.detailsSectionHelp}
        />

        <PeopleEditor
          people={form.people}
          onChange={(p) => set("people", p)}
          sectionLabel={f.peopleSectionTitle}
          sectionHelp={f.peopleHelp}
        />

        <ScheduleEditor
          schedule={form.schedule}
          onChange={(s) => set("schedule", s)}
          sectionLabel={f.scheduleSectionTitle}
          sectionHelp={f.scheduleHelp}
          peopleOptions={form.people.map((p, i) => ({ id: p.id ?? String(i), name: p.name }))}
        />

        <OrgsEditor
          orgs={form.orgs}
          onChange={(o) => set("orgs", o)}
          sectionLabel={f.orgsSectionTitle}
          sectionHelp={f.orgsHelp}
        />

        <PrizesEditor
          prizes={form.prizes}
          onChange={(p) => set("prizes", p)}
          sectionLabel={f.prizesSectionTitle}
          sectionHelp={f.prizesHelp}
        />

        <FaqsEditor
          faqs={form.faqs}
          onChange={(q) => set("faqs", q)}
          sectionLabel={f.faqsSectionTitle}
          sectionHelp={f.faqsHelp}
        />

        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {notice && !error && (
          <p aria-live="polite" className="text-sm text-success">
            {notice}
          </p>
        )}

        <button type="submit" className="btn-primary self-start" disabled={pending || cancelling || cancelled || coverUploading}>
          {pending ? f.saving : f.save}
        </button>
      </form>

      {event.status === "approved" && (
        <section className="card flex flex-col gap-3 border-danger/40">
          <h2 className="eyebrow text-danger">{f.dangerZone}</h2>
          {cancelled ? (
            <p role="status" className="text-sm text-fg-muted">{f.cancelledNotice}</p>
          ) : (
            <>
              {cancelError && <p role="alert" className="text-sm text-danger">{cancelError}</p>}
              <p className="text-sm text-fg-muted">{f.cancelHelp}</p>
              <button type="button" className="btn-danger self-start" disabled={cancelling || pending} onClick={cancelEvent}>
                {cancelling ? f.cancelling : f.cancelEvent}
              </button>
            </>
          )}
        </section>
      )}
    </div>
  );
}
