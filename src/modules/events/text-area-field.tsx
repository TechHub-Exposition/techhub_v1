"use client";

/**
 * A labeled text box that grows with its text (textarea.input in globals.css) and shows how much of
 * the limit is used, because `maxLength` otherwise stops the typing without saying why.
 */
export function TextAreaField({
  id,
  label,
  help,
  value,
  onChange,
  maxLength,
  minLength,
  required,
  className = "",
}: {
  id: string;
  label: string;
  help?: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  minLength?: number;
  required?: boolean;
  /** Minimum height, such as `min-h-48`. */
  className?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-fg">{label}</label>
      <textarea
        id={id}
        className={`input ${className}`}
        value={value}
        minLength={minLength}
        maxLength={maxLength}
        required={required}
        aria-describedby={help ? `${id}-help` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="flex justify-between gap-4 text-xs text-fg-muted">
        <p id={`${id}-help`}>{help}</p>
        <p className="shrink-0 tabular-nums">{value.length.toLocaleString("en")} / {maxLength.toLocaleString("en")}</p>
      </div>
    </div>
  );
}
