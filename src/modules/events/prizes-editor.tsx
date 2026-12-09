"use client";
import type { ReactNode } from "react";
import { messages } from "@/lib/messages/en";
import type { PrizeInput } from "./schemas";

const f = messages.submit;

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-fg">
        {label}
      </label>
      {children}
    </div>
  );
}

type PrizesEditorProps = {
  prizes: PrizeInput[];
  onChange: (prizes: PrizeInput[]) => void;
  sectionLabel: string;
  sectionHelp: string;
  maxItems?: number;
};

export function PrizesEditor({
  prizes,
  onChange,
  sectionLabel,
  sectionHelp,
  maxItems = 20,
}: PrizesEditorProps) {
  function updatePrize(i: number, patch: Partial<PrizeInput>) {
    onChange(prizes.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  }

  function removePrize(i: number) {
    onChange(prizes.filter((_, idx) => idx !== i));
  }

  function addPrize() {
    if (prizes.length >= maxItems) return;
    onChange([
      ...prizes,
      { id: crypto.randomUUID(), place_label: "", amount_lkr: null, description: "" },
    ]);
  }

  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-4">
      <legend className="text-sm font-semibold text-fg">{sectionLabel}</legend>
      <p className="text-xs text-fg-muted">{sectionHelp}</p>
      {prizes.map((p, i) => (
        <div key={p.id ?? i} className="flex flex-col gap-2 rounded-lg border border-line/60 p-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field id={`prize-place-${i}`} label={f.prizePlace}>
              <input
                id={`prize-place-${i}`}
                className="input"
                value={p.place_label}
                maxLength={40}
                onChange={(e) => updatePrize(i, { place_label: e.target.value })}
              />
            </Field>
            <Field id={`prize-amount-${i}`} label={f.prizeAmount}>
              <input
                id={`prize-amount-${i}`}
                type="number"
                min={0}
                step={1}
                className="input"
                value={p.amount_lkr === null || p.amount_lkr === undefined ? "" : String(p.amount_lkr)}
                onChange={(e) => {
                  const v = e.target.value;
                  updatePrize(i, { amount_lkr: v === "" ? null : Number(v) });
                }}
              />
            </Field>
          </div>
          <Field id={`prize-desc-${i}`} label={f.prizeDescription}>
            <input
              id={`prize-desc-${i}`}
              className="input"
              value={p.description ?? ""}
              maxLength={300}
              onChange={(e) => updatePrize(i, { description: e.target.value })}
            />
          </Field>
          <button type="button" className="btn-danger self-start" onClick={() => removePrize(i)}>
            {f.removePerson}
          </button>
        </div>
      ))}
      {prizes.length < maxItems && (
        <button type="button" className="btn-secondary self-start" onClick={addPrize}>
          {f.addPrize}
        </button>
      )}
      {prizes.length >= maxItems && (
        <p className="text-xs text-fg-muted">{f.prizesMaxReached(maxItems)}</p>
      )}
    </fieldset>
  );
}
