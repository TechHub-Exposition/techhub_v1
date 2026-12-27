"use client";
import { useState } from "react";
import { messages } from "@/lib/messages/en";
import {
  MAX_KEY_DATES, MIN_TIMELINE_DATES, buildTimeline, keyDatesFromDraft, lastDay, presetFor, unusedPresets,
  type KeyDateDraft, type KeyDatePreset,
} from "./key-dates";
import { KeyDatesTimeline } from "./key-dates-timeline";
import { fromSltInputValue } from "./slt-datetime";
import { formatEventDay } from "./format";

const f = messages.keyDates.form;

/**
 * FR-TYPE-19: milestones around the event. A ready-made set names the usual ones for the event type;
 * the organizer fills in dates and sees the timeline visitors will get.
 */
export function KeyDatesEditor({
  type,
  rows,
  onChange,
  startsAt,
  endsAt,
}: {
  type: string;
  rows: KeyDateDraft[];
  onChange: (rows: KeyDateDraft[]) => void;
  /** The form's own start and end, as datetime-local values. */
  startsAt: string;
  endsAt: string;
}) {
  const [openedAt] = useState(() => Date.now());
  const start = fromSltInputValue(startsAt);
  const end = fromSltInputValue(endsAt);
  const room = MAX_KEY_DATES - rows.length;
  const unused = unusedPresets(type, rows);
  const stored = keyDatesFromDraft(rows, end);
  const preview = start && end && Date.parse(end) > Date.parse(start) ? buildTimeline({ startsAt: start, endsAt: end, keyDates: stored }) : [];
  const undated = rows.some((row) => row.kind !== "main_event" && row.title.trim() && !row.date);

  function add(presets: KeyDatePreset[]) {
    onChange([...rows, ...presets.slice(0, room).map((preset) => ({ ...preset, id: crypto.randomUUID(), date: "", time: "" }))]);
  }
  function update(id: string, patch: Partial<KeyDateDraft>) {
    onChange(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  return (
    <fieldset className="key-dates-editor">
      <legend className="text-sm font-semibold text-fg">{messages.keyDates.heading}</legend>
      <p className="text-xs text-fg-muted">{f.help}</p>

      {rows.map((row) => (
        <div key={row.id} className="key-dates-row" role="group" aria-label={row.title || f.what}>
          <label className="key-dates-what">
            <span>{f.what}</span>
            <input className="input" value={row.title} maxLength={60} onChange={(e) => update(row.id, { title: e.target.value })} />
          </label>
          {row.kind === "main_event" ? (
            <p className="key-dates-fixed">{f.sameAsEnd}{end && <span>{formatEventDay(lastDay(end))}</span>}</p>
          ) : (
            <div className="key-dates-inputs">
              <label>
                <span>{f.date}</span>
                <input type="date" className="input" value={row.date} onChange={(e) => update(row.id, { date: e.target.value })} />
              </label>
              <label>
                <span>{f.time}</span>
                <input type="time" className="input" value={row.time} onChange={(e) => update(row.id, { time: e.target.value })} />
              </label>
            </div>
          )}
          <button type="button" className="key-dates-remove" aria-label={f.removeLabel(row.title.trim())} title={f.remove} onClick={() => onChange(rows.filter((r) => r.id !== row.id))}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
          {row.kind === "registration_closes" && <p className="key-dates-note">{f.registrationClosesHelp}</p>}
        </div>
      ))}

      {rows.length === 0 ? (
        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn-secondary" onClick={() => add(presetFor(type))}>{f.useSet}</button>
          <button type="button" className="btn-secondary" onClick={() => add([{ kind: "other", title: "" }])}>{f.add}</button>
        </div>
      ) : room > 0 ? (
        <div className="key-dates-add">
          {unused.length > 0 && <span>{f.quickAdd}</span>}
          {unused.map((preset) => (
            <button key={preset.title} type="button" className="chip" onClick={() => add([preset])}>{preset.title}</button>
          ))}
          <button type="button" className="btn-secondary" onClick={() => add([{ kind: "other", title: "" }])}>{f.add}</button>
        </div>
      ) : (
        <p className="text-xs text-fg-muted">{f.max(MAX_KEY_DATES)}</p>
      )}

      {undated && <p className="text-xs text-fg-muted">{f.undated}</p>}
      {preview.length >= MIN_TIMELINE_DATES ? (
        <div className="key-dates-preview">
          <p className="text-xs text-fg-muted">{f.preview}</p>
          <KeyDatesTimeline dates={preview} renderedAt={openedAt} />
        </div>
      ) : preview.length > 0 ? (
        <p className="text-xs text-fg-muted">{f.previewHint(MIN_TIMELINE_DATES - preview.length)}</p>
      ) : null}
    </fieldset>
  );
}
