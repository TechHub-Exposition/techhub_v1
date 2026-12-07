// jsonb values (details, section rows) are objects: String() would print "[object Object]".
function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/**
 * Keeps only the keys present in `after` whose value actually changed from `before`. `before` is
 * the full previous row (event_review.previous_snapshot, every DB column); `after` is the curated
 * current-snapshot projection, so looping over `after`'s keys - not `before`'s - is what keeps
 * administrative columns (status, updated_at, approved_at, ...) out of the diff.
 */
export function changedFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): { before: Record<string, unknown>; after: Record<string, unknown> } {
  const result = { before: {} as Record<string, unknown>, after: {} as Record<string, unknown> };
  for (const key of Object.keys(after)) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      result.before[key] = before[key];
      result.after[key] = after[key];
    }
  }
  return result;
}

/** FR-ADM-2, -11: before/after field diff, shared by the pending queue and the unreviewed queue. */
export function Diff({ before, after }: { before: Record<string, unknown> | null; after: Record<string, unknown> | null }) {
  const keys = Array.from(new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]));
  if (keys.length === 0) return null;
  return (
    <dl className="grid grid-cols-1 gap-1 text-sm">
      {keys.map((key) => (
        <div key={key} className="flex flex-wrap gap-2">
          <dt className="font-medium text-fg">{key}</dt>
          <dd className="text-danger line-through">{formatValue(before?.[key])}</dd>
          <dd className="text-success">{formatValue(after?.[key])}</dd>
        </div>
      ))}
    </dl>
  );
}
