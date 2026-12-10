"use client";

import { useState, type RefObject } from "react";
import { messages } from "@/lib/messages/en";

const labels = messages.heroEditor;

const controls = [
  { key: "--hero-title-scale", label: labels.titleSize, min: 65, max: 135, defaultValue: 100, unit: "%" },
  { key: "--hero-headline-scale", label: labels.headlineSize, min: 65, max: 135, defaultValue: 100, unit: "%" },
  { key: "--hero-description-scale", label: labels.descriptionSize, min: 75, max: 150, defaultValue: 100, unit: "%" },
  { key: "--hero-copy-x", label: labels.copyX, min: -160, max: 160, defaultValue: 0, unit: "px" },
  { key: "--hero-copy-y", label: labels.copyY, min: -150, max: 180, defaultValue: 0, unit: "px" },
  { key: "--hero-laptop-scale", label: labels.laptopSize, min: 60, max: 145, defaultValue: 100, unit: "%" },
  { key: "--hero-laptop-x", label: labels.laptopX, min: -220, max: 220, defaultValue: 0, unit: "px" },
  { key: "--hero-laptop-y", label: labels.laptopY, min: -240, max: 240, defaultValue: 0, unit: "px" },
] as const;

type Control = (typeof controls)[number];
type Values = Partial<Record<Control["key"], number>>;

export function HeroEditor({ hero }: { hero: RefObject<HTMLElement | null> }) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Values>({});
  const [status, setStatus] = useState("");
  const [settings, setSettings] = useState("");

  function change(control: Control, value: number) {
    hero.current?.style.setProperty(control.key, control.unit === "%" ? String(value / 100) : `${value}px`);
    setValues((previous) => ({ ...previous, [control.key]: value }));
    setSettings("");
    setStatus("");
  }

  function reset() {
    for (const control of controls) hero.current?.style.removeProperty(control.key);
    setValues({});
    setSettings("");
    setStatus(labels.resetDone);
  }

  async function copy() {
    const size = labels.viewport(window.innerWidth, window.innerHeight);
    const lines = controls.map(({ key, label, defaultValue, unit }) =>
      `${label}: ${values[key] ?? defaultValue}${unit}`,
    );
    const result = [labels.summary, size, ...lines].join("\n");
    setSettings(result);
    try {
      await navigator.clipboard.writeText(result);
      setStatus(labels.copied);
    } catch {
      setStatus(labels.copyFallback);
    }
  }

  return (
    <div className="fixed right-3 bottom-3 z-40 flex max-w-[calc(100vw-1.5rem)] flex-col items-end gap-2">
      <aside id="hero-editor" hidden={!open} aria-label={labels.title}
        className="max-h-[72dvh] w-80 max-w-full overflow-auto rounded-2xl border border-line-gold bg-surface p-4 text-sm text-fg shadow-card">
        <h2 className="text-base font-bold">{labels.title}</h2>
        <p className="mt-1 text-fg-muted">{labels.instructions}</p>
        <div className="my-3 grid gap-2">
          {controls.map((control) => (
            <label key={control.key} className="grid gap-1">
              <span className="flex justify-between gap-3">
                {control.label}<output>{values[control.key] ?? control.defaultValue}{control.unit}</output>
              </span>
              <input type="range" className="w-full accent-gold-400" min={control.min} max={control.max}
                value={values[control.key] ?? control.defaultValue}
                onChange={(event) => change(control, event.currentTarget.valueAsNumber)} />
            </label>
          ))}
        </div>
        <div className="flex gap-2">
          <button className="nav-link min-h-11 bg-gold-200 text-bg hover:bg-gold-50 hover:text-bg" type="button" onClick={copy}>{labels.copy}</button>
          <button className="nav-link min-h-11" type="button" onClick={reset}>{labels.reset}</button>
        </div>
        <p role="status" className="mt-1 text-fg-muted">{status}</p>
        {settings && <textarea aria-label={labels.settings} readOnly value={settings}
          className="input mt-2 min-h-24 text-xs" onFocus={(event) => event.currentTarget.select()} />}
      </aside>
      <button type="button" className="btn-solid shadow-btn" aria-controls="hero-editor" aria-expanded={open}
        onClick={() => setOpen((previous) => !previous)}>
        {open ? labels.close : labels.open}
      </button>
    </div>
  );
}
