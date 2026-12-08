"use client";
import { useState, type ReactNode } from "react";
import { messages } from "@/lib/messages/en";
import type { ScheduleItemInput } from "./schemas";

const f = messages.submit;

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

type ScheduleEditorProps = {
  schedule: ScheduleItemInput[];
  onChange: (schedule: ScheduleItemInput[]) => void;
  sectionLabel: string;
  sectionHelp: string;
  peopleOptions: { id: string; name: string }[];
  maxItems?: number;
};

export function ScheduleEditor({
  schedule,
  onChange,
  sectionLabel,
  sectionHelp,
  peopleOptions,
  maxItems = 100,
}: ScheduleEditorProps) {
  const [rows, setRows] = useState<ScheduleItemInput[]>(schedule);

  function updateScheduleItem(i: number, patch: Partial<ScheduleItemInput>) {
    setRows((prev) => prev.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));
  }

  function removeScheduleItem(i: number) {
    setRows((prev) => prev.filter((_, idx) => idx !== i));
  }

  function addScheduleItem() {
    if (rows.length >= maxItems) return;
    setRows((prev) => [...prev, { starts_at: "", ends_at: "", title: "", description: "", track: "", person_ids: [] }]);
  }

  function handleChange() {
    onChange(rows);
  }

  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-4">
      <legend className="text-sm font-semibold text-fg">{sectionLabel}</legend>
      <p className="text-xs text-fg-muted">{sectionHelp}</p>
      {rows.map((s, i) => (
        <div key={i} className="flex flex-col gap-2 rounded border border-line/60 p-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field id={`sched-starts-${i}`} label={f.scheduleStarts}>
              <input
                id={`sched-starts-${i}`}
                type="datetime-local"
                className="input"
                value={s.starts_at}
                onChange={(e) => {
                  updateScheduleItem(i, { starts_at: e.target.value });
                  handleChange();
                }}
              />
            </Field>
            <Field id={`sched-ends-${i}`} label={f.scheduleEnds}>
              <input
                id={`sched-ends-${i}`}
                type="datetime-local"
                className="input"
                value={s.ends_at}
                onChange={(e) => {
                  updateScheduleItem(i, { ends_at: e.target.value });
                  handleChange();
                }}
              />
            </Field>
          </div>
          <Field id={`sched-title-${i}`} label={f.scheduleTitle}>
            <input
              id={`sched-title-${i}`}
              className="input"
              value={s.title}
              maxLength={120}
              onChange={(e) => {
                updateScheduleItem(i, { title: e.target.value });
                handleChange();
              }}
            />
          </Field>
          <Field id={`sched-description-${i}`} label={f.scheduleDescription} help={f.scheduleDescription}>
            <input
              id={`sched-description-${i}`}
              className="input"
              value={s.description}
              maxLength={500}
              onChange={(e) => {
                updateScheduleItem(i, { description: e.target.value });
                handleChange();
              }}
            />
          </Field>
          <Field id={`sched-track-${i}`} label={f.scheduleTrack}>
            <input
              id={`sched-track-${i}`}
              className="input"
              value={s.track}
              maxLength={40}
              onChange={(e) => {
                updateScheduleItem(i, { track: e.target.value });
                handleChange();
              }}
            />
          </Field>
          {peopleOptions.length > 0 && (
            <Field id={`sched-people-${i}`} label={f.schedulePeople} help={f.schedulePeopleHelp}>
              <select
                id={`sched-people-${i}`}
                className="input"
                multiple
                value={s.person_ids}
                onChange={(e) => {
                  const selected = Array.from(e.target.selectedOptions).map((o) => o.value);
                  updateScheduleItem(i, { person_ids: selected });
                  handleChange();
                }}
              >
                {peopleOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <button type="button" className="btn-danger self-start" onClick={() => { removeScheduleItem(i); handleChange(); }}>
            {f.removeScheduleItem}
          </button>
        </div>
      ))}
      {rows.length < maxItems && (
        <button type="button" className="btn-secondary self-start" onClick={addScheduleItem}>
          {f.addScheduleItem}
        </button>
      )}
      {rows.length >= maxItems && (
        <p className="text-xs text-fg-muted">Maximum of {maxItems} schedule items reached.</p>
      )}
    </fieldset>
  );
}