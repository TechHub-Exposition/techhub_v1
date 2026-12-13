"use client";

import { useRouter } from "next/navigation";
import { startTransition, useState, type ChangeEvent, type ReactNode } from "react";
import { messages } from "@/lib/messages/en";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { LogoImageError, processEditionCover } from "./logo-image";
import { deleteSeriesEditionAction, saveSeriesEditionAction } from "./series-actions";
import type { ManagedSeriesEdition, SeriesManageInfo } from "./series-queries";
import { SERIES_MAX_STATS } from "./series-schemas";

const s = messages.series;

type FormState = {
  id?: string;
  year: string;
  title: string;
  heldOn: string;
  coverPath: string;
  story: string;
  stats: { label: string; value: string }[];
  highlight: string;
  photoAlbumUrl: string;
  recapUrl: string;
  eventId: string;
};

const emptyForm = (): FormState => ({
  year: String(new Date().getFullYear() - 1),
  title: "",
  heldOn: "",
  coverPath: "",
  story: "",
  stats: [],
  highlight: "",
  photoAlbumUrl: "",
  recapUrl: "",
  eventId: "",
});

const fromEdition = (e: ManagedSeriesEdition): FormState => ({
  id: e.id,
  year: String(e.year),
  title: e.title,
  heldOn: e.heldOn ?? "",
  coverPath: e.coverPath ?? "",
  story: e.story ?? "",
  stats: e.stats.map((st) => ({ ...st })),
  highlight: e.highlight ?? "",
  photoAlbumUrl: e.photoAlbumUrl ?? "",
  recapUrl: e.recapUrl ?? "",
  eventId: e.eventId ?? "",
});

const statusChip: Record<ManagedSeriesEdition["status"], { label: string; className: string }> = {
  pending: { label: s.statusPending, className: "chip text-warning" },
  approved: { label: s.statusApproved, className: "chip text-success" },
  rejected: { label: s.statusRejected, className: "chip text-danger" },
};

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

/** FR-SER-3: a series page member adds, edits and removes past-edition stories. */
export function SeriesEditionsManager({ info, userId }: { info: SeriesManageInfo; userId: string }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [coverUploading, setCoverUploading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));

  async function onCover(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setCoverUploading(true);
    try {
      const processed = await processEditionCover(file);
      const path = `${userId}/${crypto.randomUUID()}.webp`;
      const { error: uploadError } = await createBrowserSupabase()
        .storage.from("event-covers")
        .upload(path, processed, { contentType: "image/webp" });
      if (uploadError) {
        setError(messages.pageCreate.logoUploadFailed);
        return;
      }
      set("coverPath", `event-covers/${path}`);
    } catch (err) {
      const reason = err instanceof LogoImageError ? err.reason : null;
      setError(
        reason === "wrong_type"
          ? messages.pageCreate.logoWrongType
          : reason === "too_large_input"
            ? messages.pageCreate.logoTooLarge
            : messages.pageCreate.logoProcessFailed,
      );
    } finally {
      setCoverUploading(false);
    }
  }

  function onSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setPending(true);
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await saveSeriesEditionAction({
        id: form.id,
        pageId: info.page.id,
        year: Number(form.year),
        title: form.title,
        heldOn: form.heldOn,
        coverPath: form.coverPath,
        story: form.story,
        stats: form.stats.filter((st) => st.label.trim() || st.value.trim()),
        highlight: form.highlight,
        photoAlbumUrl: form.photoAlbumUrl,
        recapUrl: form.recapUrl,
        eventId: form.eventId,
      });
      setPending(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNotice(result.status === "approved" ? s.saved : s.savedPending);
      setForm(null);
      router.refresh();
    });
  }

  function onDelete(id: string) {
    setPending(true);
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await deleteSeriesEditionAction({ id });
      setPending(false);
      setConfirmDelete(null);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNotice(s.deleted);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {notice ? (
        <p role="status" className="text-sm text-success">
          {notice}
        </p>
      ) : null}
      {error && !form ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      {info.editions.length === 0 ? (
        <p className="text-fg-muted">{s.empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {info.editions.map((edition) => (
            <li key={edition.id} className="card flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-col">
                <span className="font-semibold text-fg">
                  {edition.year} · {edition.title}
                </span>
                {edition.highlight ? <span className="text-sm text-fg-muted">{edition.highlight}</span> : null}
              </div>
              <div className="flex items-center gap-2">
                <span className={statusChip[edition.status].className}>{statusChip[edition.status].label}</span>
                <button type="button" className="btn-secondary" disabled={pending} onClick={() => { setError(null); setForm(fromEdition(edition)); }}>
                  {s.edit}
                </button>
                {confirmDelete === edition.id ? (
                  <>
                    <button type="button" className="btn-secondary text-danger" disabled={pending} onClick={() => onDelete(edition.id)}>
                      {s.deleteConfirm}
                    </button>
                    <button type="button" className="nav-link" onClick={() => setConfirmDelete(null)}>
                      {s.cancel}
                    </button>
                  </>
                ) : (
                  <button type="button" className="nav-link text-danger" disabled={pending} onClick={() => setConfirmDelete(edition.id)}>
                    {s.delete}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {!form ? (
        <div>
          <button type="button" className="btn-solid" onClick={() => { setError(null); setNotice(null); setForm(emptyForm()); }}>
            {s.add}
          </button>
        </div>
      ) : (
        <form onSubmit={onSave} className="card flex flex-col gap-4" aria-label={form.id ? s.edit : s.add}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field id="edition-year" label={s.year}>
              <input id="edition-year" type="number" min={1990} max={2100} required className="input" value={form.year} onChange={(e) => set("year", e.target.value)} />
            </Field>
            <div className="sm:col-span-2">
              <Field id="edition-title" label={s.title} help={s.titleHelp}>
                <input id="edition-title" required maxLength={80} className="input" value={form.title} onChange={(e) => set("title", e.target.value)} />
              </Field>
            </div>
          </div>
          <Field id="edition-held-on" label={s.heldOn}>
            <input id="edition-held-on" type="date" className="input" value={form.heldOn} onChange={(e) => set("heldOn", e.target.value)} />
          </Field>
          <Field id="edition-cover" label={s.cover} help={s.coverHelp}>
            {form.coverPath ? (
              <div className="flex items-center gap-3">
                <p className="text-sm text-success">{s.coverUploaded}</p>
                <button type="button" className="nav-link !px-0" onClick={() => set("coverPath", "")}>
                  {s.coverRemove}
                </button>
              </div>
            ) : (
              <input id="edition-cover" type="file" accept="image/jpeg,image/png,image/webp" className="input" onChange={onCover} disabled={coverUploading} />
            )}
            {coverUploading ? <p className="text-xs text-fg-muted">{s.coverUploading}</p> : null}
          </Field>
          <Field id="edition-story" label={s.story} help={s.storyHelp}>
            <textarea id="edition-story" rows={6} maxLength={1500} className="input" value={form.story} onChange={(e) => set("story", e.target.value)} />
          </Field>

          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-semibold text-fg">{s.stats}</legend>
            {form.stats.map((stat, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <input aria-label={s.statLabel} placeholder={s.statLabel} maxLength={20} className="input flex-1" value={stat.label}
                  onChange={(e) => set("stats", form.stats.map((st, j) => (j === i ? { ...st, label: e.target.value } : st)))} />
                <input aria-label={s.statValue} placeholder={s.statValue} maxLength={12} className="input w-32" value={stat.value}
                  onChange={(e) => set("stats", form.stats.map((st, j) => (j === i ? { ...st, value: e.target.value } : st)))} />
                <button type="button" className="nav-link" onClick={() => set("stats", form.stats.filter((_, j) => j !== i))}>
                  {s.removeStat}
                </button>
              </div>
            ))}
            {form.stats.length < SERIES_MAX_STATS ? (
              <div>
                <button type="button" className="btn-secondary" onClick={() => set("stats", [...form.stats, { label: "", value: "" }])}>
                  {s.addStat}
                </button>
              </div>
            ) : null}
          </fieldset>

          <Field id="edition-highlight" label={s.highlight} help={s.highlightHelp}>
            <input id="edition-highlight" maxLength={120} className="input" value={form.highlight} onChange={(e) => set("highlight", e.target.value)} />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="edition-photos" label={s.photoAlbumUrl} help={s.linkHelp}>
              <input id="edition-photos" type="url" maxLength={500} className="input" value={form.photoAlbumUrl} onChange={(e) => set("photoAlbumUrl", e.target.value)} />
            </Field>
            <Field id="edition-recap" label={s.recapUrl} help={s.linkHelp}>
              <input id="edition-recap" type="url" maxLength={500} className="input" value={form.recapUrl} onChange={(e) => set("recapUrl", e.target.value)} />
            </Field>
          </div>
          {info.pastEvents.length > 0 ? (
            <Field id="edition-event" label={s.event}>
              <select id="edition-event" className="input" value={form.eventId} onChange={(e) => set("eventId", e.target.value)}>
                <option value="">{s.eventNone}</option>
                {info.pastEvents.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title} ({ev.startsAt.slice(0, 4)})
                  </option>
                ))}
              </select>
            </Field>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex items-center gap-3">
            <button type="submit" className="btn-solid" disabled={pending || coverUploading}>
              {pending ? s.saving : s.save}
            </button>
            <button type="button" className="nav-link" onClick={() => { setForm(null); setError(null); }}>
              {s.cancel}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
