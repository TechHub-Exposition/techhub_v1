"use client";
import type { ReactNode } from "react";
import { messages } from "@/lib/messages/en";
import type { FaqInput } from "./schemas";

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

type FaqsEditorProps = {
  faqs: FaqInput[];
  onChange: (faqs: FaqInput[]) => void;
  sectionLabel: string;
  sectionHelp: string;
  maxItems?: number;
};

export function FaqsEditor({
  faqs,
  onChange,
  sectionLabel,
  sectionHelp,
  maxItems = 30,
}: FaqsEditorProps) {
  function updateFaq(i: number, patch: Partial<FaqInput>) {
    onChange(faqs.map((q, idx) => (idx === i ? { ...q, ...patch } : q)));
  }

  function removeFaq(i: number) {
    onChange(faqs.filter((_, idx) => idx !== i));
  }

  function addFaq() {
    if (faqs.length >= maxItems) return;
    onChange([...faqs, { id: crypto.randomUUID(), kind: "faq", question: "", answer: "" }]);
  }

  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-4">
      <legend className="text-sm font-semibold text-fg">{sectionLabel}</legend>
      <p className="text-xs text-fg-muted">{sectionHelp}</p>
      {faqs.map((q, i) => (
        <div key={q.id ?? i} className="flex flex-col gap-2 rounded-lg border border-line/60 p-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[140px_1fr]">
            <Field id={`faq-kind-${i}`} label={f.faqKind}>
              <select
                id={`faq-kind-${i}`}
                className="input"
                value={q.kind}
                onChange={(e) => updateFaq(i, { kind: e.target.value as FaqInput["kind"] })}
              >
                <option value="faq">{f.faqKindFaq}</option>
                <option value="rule">{f.faqKindRule}</option>
              </select>
            </Field>
            <Field id={`faq-q-${i}`} label={f.faqQuestion}>
              <input
                id={`faq-q-${i}`}
                className="input"
                value={q.question}
                maxLength={200}
                onChange={(e) => updateFaq(i, { question: e.target.value })}
              />
            </Field>
          </div>
          <Field id={`faq-a-${i}`} label={f.faqAnswer}>
            <textarea
              id={`faq-a-${i}`}
              className="input min-h-20"
              value={q.answer ?? ""}
              maxLength={1000}
              onChange={(e) => updateFaq(i, { answer: e.target.value })}
            />
          </Field>
          <button type="button" className="btn-danger self-start" onClick={() => removeFaq(i)}>
            {f.removePerson}
          </button>
        </div>
      ))}
      {faqs.length < maxItems && (
        <button type="button" className="btn-secondary self-start" onClick={addFaq}>
          {f.addFaq}
        </button>
      )}
      {faqs.length >= maxItems && (
        <p className="text-xs text-fg-muted">{f.faqsMaxReached(maxItems)}</p>
      )}
    </fieldset>
  );
}
