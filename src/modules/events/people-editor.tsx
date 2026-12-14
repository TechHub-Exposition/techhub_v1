"use client";
import type { ReactNode } from "react";
import { messages } from "@/lib/messages/en";
import type { PersonInput } from "./schemas";
import { SquareImageField } from "./square-image-field";

const f = messages.submit;

const ROLES: { value: PersonInput["role"]; label: string }[] = [
  { value: "speaker", label: f.roleSpeaker },
  { value: "instructor", label: f.roleInstructor },
  { value: "judge", label: f.roleJudge },
  { value: "mentor", label: f.roleMentor },
  { value: "panelist", label: f.rolePanelist },
  { value: "host", label: f.roleHost },
];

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

type PeopleEditorProps = {
  people: PersonInput[];
  onChange: (people: PersonInput[]) => void;
  sectionLabel: string;
  sectionHelp: string;
  userId?: string;
  maxItems?: number;
};

export function PeopleEditor({
  people,
  onChange,
  sectionLabel,
  sectionHelp,
  userId,
  maxItems = 50,
}: PeopleEditorProps) {
  function updatePerson(i: number, patch: Partial<PersonInput>) {
    onChange(people.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  }

  function removePerson(i: number) {
    onChange(people.filter((_, idx) => idx !== i));
  }

  function addPerson() {
    if (people.length >= maxItems) return;
    onChange([
      ...people,
      { id: crypto.randomUUID(), name: "", role: "speaker", title: "", photo_path: "", link_url: "", consent: false },
    ]);
  }

  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-4">
      <legend className="text-sm font-semibold text-fg">{sectionLabel}</legend>
      <p className="text-xs text-fg-muted">{sectionHelp}</p>
      {people.map((p, i) => (
        <div key={p.id ?? i} className="flex flex-col gap-2 rounded-lg border border-line/60 p-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[2fr_1fr_1fr] sm:items-end">
            <Field id={`person-name-${i}`} label={f.personName}>
              <input
                id={`person-name-${i}`}
                className="input"
                value={p.name}
                maxLength={80}
                onChange={(e) => {
                  updatePerson(i, { name: e.target.value });
                }}
              />
            </Field>
            <Field id={`person-role-${i}`} label={f.personRole}>
              <select
                id={`person-role-${i}`}
                className="input"
                value={p.role}
                onChange={(e) => {
                  updatePerson(i, { role: e.target.value as PersonInput["role"] });
                }}
              >
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field id={`person-title-${i}`} label={f.personTitle}>
              <input
                id={`person-title-${i}`}
                className="input"
                value={p.title}
                maxLength={80}
                onChange={(e) => {
                  updatePerson(i, { title: e.target.value });
                }}
              />
            </Field>
          </div>
          <div className="flex flex-col gap-3">
            <SquareImageField
              id={`person-photo-${i}`}
              label={f.personPhoto}
              uploadLabel={f.personPhotoUpload}
              removeLabel={f.personPhotoRemove}
              userId={userId}
              value={p.photo_path ?? ""}
              onChange={(photo_path) => updatePerson(i, { photo_path })}
            />
            <Field id={`person-link-${i}`} label={f.personLink} help={f.personLinkHelp}>
              <input
                id={`person-link-${i}`}
                type="url"
                className="input"
                value={p.link_url}
                onChange={(e) => {
                  updatePerson(i, { link_url: e.target.value });
                }}
              />
            </Field>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <label htmlFor={`person-consent-${i}`} className="flex items-center gap-2 text-sm font-semibold text-fg">
                <input
                  id={`person-consent-${i}`}
                  type="checkbox"
                  className="shrink-0"
                  required={Boolean(p.name.trim())}
                  checked={p.consent}
                  onChange={(e) => updatePerson(i, { consent: e.target.checked })}
                />
                {f.personConsent}
              </label>
              <button type="button" className="btn-danger self-end" onClick={() => removePerson(i)}>
                {f.removePerson}
              </button>
            </div>
          </div>
        </div>
      ))}
      {people.length < maxItems && (
        <button type="button" className="btn-secondary self-start" onClick={addPerson}>
          {f.addPerson}
        </button>
      )}
      {people.length >= maxItems && (
        <p className="text-xs text-fg-muted">{f.peopleMaxReached(maxItems)}</p>
      )}
    </fieldset>
  );
}
