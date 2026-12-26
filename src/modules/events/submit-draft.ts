/**
 * An unfinished submit form, kept in this browser so a reload or a closed tab loses nothing
 * (FR-SUB-14). One draft per account, never sent anywhere until the person submits.
 */
const KEEP_MS = 7 * 86_400_000;
/** The weekly cleanup deletes uploads no event uses after 48 hours; stop trusting them well before. */
const UPLOADS_MS = 24 * 3_600_000;

type DraftForm = {
  title: string;
  summary: string;
  description_md: string;
  cover_path: string;
  people: { photo_path?: string }[];
  orgs: { logo_path?: string }[];
};

export type SubmitDraft<T> = { form: T; startedAt: number; savedAt: number };

export function draftKey(userId: string): string {
  return `techhub:submit-draft:1:${userId}`;
}

/** Nothing worth keeping until the person has typed something. */
export function hasContent(form: DraftForm): boolean {
  return Boolean(form.title.trim() || form.summary.trim() || form.description_md.trim());
}

/** Reads a stored draft over the form's defaults. Anything unreadable, empty or old is no draft. */
export function parseDraft<T extends DraftForm>(
  raw: string | null,
  defaults: T,
  now: number,
): (SubmitDraft<T> & { uploadsDropped: boolean }) | null {
  if (!raw) return null;
  let stored: SubmitDraft<Partial<T>>;
  try {
    stored = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!stored?.form || typeof stored.form !== "object" || !(now - stored.savedAt < KEEP_MS)) return null;
  // Only known fields, and only of the expected kind: an older release may have stored another shape.
  const form = { ...defaults };
  for (const key of Object.keys(defaults) as (keyof T)[]) {
    const value = stored.form[key];
    if (value != null && typeof value === typeof defaults[key] && Array.isArray(value) === Array.isArray(defaults[key])) {
      form[key] = value as T[keyof T];
    }
  }
  if (!hasContent(form)) return null;
  const hasUploads = Boolean(form.cover_path || form.people.some((p) => p.photo_path) || form.orgs.some((o) => o.logo_path));
  const uploadsDropped = hasUploads && !(now - stored.startedAt < UPLOADS_MS);
  if (uploadsDropped) {
    form.cover_path = "";
    form.people = form.people.map((p) => ({ ...p, photo_path: "" }));
    form.orgs = form.orgs.map((o) => ({ ...o, logo_path: "" }));
  }
  return { form, savedAt: stored.savedAt, startedAt: uploadsDropped ? now : stored.startedAt, uploadsDropped };
}

/** Storage can be full or blocked (private windows): the form still works, just without a draft. */
export function readStoredDraft(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function storeDraft(key: string, draft: SubmitDraft<unknown> | null) {
  try {
    if (draft) window.localStorage.setItem(key, JSON.stringify(draft));
    else window.localStorage.removeItem(key);
  } catch {
    // Nothing to do: see readStoredDraft.
  }
}
