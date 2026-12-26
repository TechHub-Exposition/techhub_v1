const nf = new Intl.NumberFormat("en-US");

export type BarRow = { key: string; label: string; value: number };

/** Card with one labeled number per row and a bar behind it, scaled to the largest row. */
export function BarList({ title, rows, note, empty }: { title: string; rows: BarRow[]; note?: string; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="rounded-xl border border-line bg-surface p-4">
      <h3 className="mb-3 text-base font-semibold text-fg">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-fg-muted">{empty}</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.key} className="relative flex items-baseline justify-between gap-3 text-sm">
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 rounded bg-gold-400/15"
                style={{ width: `${(r.value / max) * 100}%` }}
              />
              <span className="relative truncate px-2 py-0.5 text-fg">{r.label}</span>
              <span className="relative tabular-nums text-fg-muted">{nf.format(r.value)}</span>
            </li>
          ))}
        </ol>
      )}
      {note && <p className="mt-3 text-xs text-fg-muted">{note}</p>}
    </section>
  );
}
