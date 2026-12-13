"use client";
import type { ReactNode } from "react";
import { messages } from "@/lib/messages/en";
import type { OrgInput } from "./schemas";
import { SquareImageField } from "./square-image-field";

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

type OrgsEditorProps = {
  orgs: OrgInput[];
  onChange: (orgs: OrgInput[]) => void;
  sectionLabel: string;
  sectionHelp: string;
  userId?: string;
  maxItems?: number;
};

export function OrgsEditor({
  orgs,
  onChange,
  sectionLabel,
  sectionHelp,
  userId,
  maxItems = 100,
}: OrgsEditorProps) {
  function updateOrg(i: number, patch: Partial<OrgInput>) {
    onChange(orgs.map((o, idx) => (idx === i ? { ...o, ...patch } : o)));
  }

  function removeOrg(i: number) {
    onChange(orgs.filter((_, idx) => idx !== i));
  }

  function addOrg() {
    if (orgs.length >= maxItems) return;
    onChange([
      ...orgs,
      {
        id: crypto.randomUUID(),
        name: "",
        kind: "sponsor",
        tier_label: "",
        logo_path: "",
        link_url: "",
        booth: "",
        slot_starts_at: "",
      },
    ]);
  }

  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-4">
      <legend className="text-sm font-semibold text-fg">{sectionLabel}</legend>
      <p className="text-xs text-fg-muted">{sectionHelp}</p>
      {orgs.map((o, i) => (
        <div key={o.id ?? i} className="flex flex-col gap-2 rounded-lg border border-line/60 p-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Field id={`org-name-${i}`} label={f.orgName}>
              <input
                id={`org-name-${i}`}
                className="input"
                value={o.name}
                maxLength={80}
                onChange={(e) => updateOrg(i, { name: e.target.value })}
              />
            </Field>
            <Field id={`org-kind-${i}`} label={f.orgKind}>
              <select
                id={`org-kind-${i}`}
                className="input"
                value={o.kind}
                onChange={(e) => updateOrg(i, { kind: e.target.value as OrgInput["kind"] })}
              >
                <option value="sponsor">{f.orgKindSponsor}</option>
                <option value="partner">{f.orgKindPartner}</option>
                <option value="exhibitor">{f.orgKindExhibitor}</option>
              </select>
            </Field>
            <Field id={`org-tier-${i}`} label={f.orgTier}>
              <input
                id={`org-tier-${i}`}
                className="input"
                value={o.tier_label ?? ""}
                maxLength={24}
                onChange={(e) => updateOrg(i, { tier_label: e.target.value })}
              />
            </Field>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Field id={`org-link-${i}`} label={f.orgLink}>
              <input
                id={`org-link-${i}`}
                type="url"
                className="input"
                value={o.link_url ?? ""}
                onChange={(e) => updateOrg(i, { link_url: e.target.value })}
              />
            </Field>
            <Field id={`org-booth-${i}`} label={f.orgBooth}>
              <input
                id={`org-booth-${i}`}
                className="input"
                value={o.booth ?? ""}
                maxLength={40}
                onChange={(e) => updateOrg(i, { booth: e.target.value })}
              />
            </Field>
            <Field id={`org-slot-${i}`} label={f.orgSlot}>
              <input
                id={`org-slot-${i}`}
                type="datetime-local"
                className="input"
                value={o.slot_starts_at ?? ""}
                onChange={(e) => updateOrg(i, { slot_starts_at: e.target.value })}
              />
            </Field>
          </div>
          <SquareImageField
            id={`org-logo-${i}`}
            label={f.orgLogo}
            uploadLabel={f.orgLogoUpload}
            removeLabel={f.orgLogoRemove}
            userId={userId}
            value={o.logo_path ?? ""}
            onChange={(logo_path) => updateOrg(i, { logo_path })}
          />
          <button type="button" className="btn-danger self-start" onClick={() => removeOrg(i)}>
            {f.removePerson}
          </button>
        </div>
      ))}
      {orgs.length < maxItems && (
        <button type="button" className="btn-secondary self-start" onClick={addOrg}>
          {f.addOrg}
        </button>
      )}
      {orgs.length >= maxItems && (
        <p className="text-xs text-fg-muted">{f.orgsMaxReached(maxItems)}</p>
      )}
    </fieldset>
  );
}
