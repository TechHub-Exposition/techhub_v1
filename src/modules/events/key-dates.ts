/**
 * Key dates (FR-TYPE-18..21): the milestones around an event. Pure functions, shared by the
 * organizer form, the feed post and the event page. "Now" is always passed in, so a cached page can
 * be brought up to date in the browser.
 */
import { messages } from "@/lib/messages/en";

const DAY_MS = 86_400_000;
const SLT_OFFSET_MS = 5.5 * 3_600_000;
const m = messages.keyDates;

export const KEY_DATE_KINDS = ["registration_opens", "registration_closes", "deadline", "main_event", "other"] as const;
export type KeyDateKind = (typeof KEY_DATE_KINDS)[number];
export const MAX_KEY_DATES = 20;
/** Fewer than this isn't a timeline: a post shows only the next date. */
export const MIN_TIMELINE_DATES = 3;

/** A stored row (DR-34). Without a time, `at` is midnight SLT and means the whole day. */
export type EventKeyDate = { id: string; kind: KeyDateKind; title: string; at: string; has_time: boolean };

export type TimelineDate = {
  id: string;
  kind: KeyDateKind;
  title: string;
  at: string;
  hasTime: boolean;
  /** When it counts as done (ms): the time, the end of that day in SLT, or the end of the event. */
  doneAt: number;
  /** Main event only: when "Happening now" starts (ms). */
  runsFrom?: number;
};

/** Days since the epoch in Sri Lanka time. */
function sltDay(ms: number): number {
  return Math.floor((ms + SLT_OFFSET_MS) / DAY_MS);
}

/** The event's last day, as its midnight in SLT. An event ending at midnight ends the day before. */
export function lastDay(endsAt: string): string {
  return new Date(sltDay(Date.parse(endsAt) - 1) * DAY_MS - SLT_OFFSET_MS).toISOString();
}

type TimelineEvent = {
  startsAt: string;
  endsAt: string;
  keyDates: EventKeyDate[];
  details?: Record<string, unknown> | null;
};

/**
 * The event's dates in order: stored rows, plus the entry deadline from the type details and the
 * event itself when the organizer didn't list them. Empty when there is nothing beyond the event.
 * The main event (a final, the event day) is the event's last day, without a time: the end says when
 * the event closes, not when the final begins.
 */
export function buildTimeline({ startsAt, endsAt, keyDates, details }: TimelineEvent): TimelineDate[] {
  const main = (title: string, id: string): TimelineDate => {
    const at = lastDay(endsAt);
    return { id, kind: "main_event", title, at, hasTime: false, doneAt: Date.parse(endsAt), runsFrom: Math.max(Date.parse(at), Date.parse(startsAt)) };
  };
  const dates = keyDates.map((row): TimelineDate => row.kind === "main_event" ? main(row.title, row.id) : {
    id: row.id,
    kind: row.kind,
    title: row.title,
    at: row.at,
    hasTime: row.has_time,
    doneAt: Date.parse(row.at) + (row.has_time ? 0 : DAY_MS),
  });

  const deadline = details?.submission_deadline;
  const deadlineMs = typeof deadline === "string" ? Date.parse(deadline) : NaN;
  if (
    typeof deadline === "string" && Number.isFinite(deadlineMs) &&
    !dates.some((d) => d.kind === "deadline" && sltDay(Date.parse(d.at)) === sltDay(deadlineMs))
  ) {
    dates.push({ id: "entry-deadline", kind: "deadline", title: m.entryDeadline, at: deadline, hasTime: true, doneAt: deadlineMs });
  }
  if (!dates.length) return [];
  if (!dates.some((d) => d.kind === "main_event")) dates.push(main(m.eventDay, "event-day"));
  // The main event closes the event, so it comes after a deadline earlier that day.
  const order = (d: TimelineDate) => (d.kind === "main_event" ? d.doneAt : Date.parse(d.at));
  return dates.sort((a, b) => order(a) - order(b) || a.doneAt - b.doneAt);
}

export function isDone(date: TimelineDate, now: number): boolean {
  return now >= date.doneAt;
}

/** The first date still to come, or undefined when all are done. */
export function nextDate(dates: TimelineDate[], now: number): TimelineDate | undefined {
  return dates.filter((d) => !isDone(d, now)).sort((a, b) => a.doneAt - b.doneAt)[0];
}

/**
 * Where today sits on a line of evenly spaced dots, 0 to 100. Null before the first date and once
 * everything is done, when "Today" would point outside the line.
 */
export function todayPosition(dates: TimelineDate[], now: number): number | null {
  const passed = dates.filter((d) => Date.parse(d.at) <= now).length;
  if (passed === 0 || dates.every((d) => isDone(d, now))) return null;
  const from = Date.parse(dates[passed - 1].at);
  const to = passed < dates.length ? Date.parse(dates[passed].at) : from;
  const step = to > from ? (now - from) / (to - from) : 0;
  return ((passed - 0.5 + step) / dates.length) * 100;
}

/** "today", "tomorrow", "in 5 days", "in 5 weeks", "in 4 months", by calendar day in SLT. */
export function relativeDay(iso: string, now: number): string {
  const days = sltDay(Date.parse(iso)) - sltDay(now);
  if (days <= 0) return m.today;
  if (days === 1) return m.tomorrow;
  if (days < 14) return m.inDays(days);
  if (days < 60) return m.inWeeks(Math.round(days / 7));
  return m.inMonths(Math.round(days / 30.4));
}

export type RegistrationWindow = { state: "open" } | { state: "closed" } | { state: "upcoming"; opensAt: string };

/** FR-TYPE-21: whether people can register now. Open unless the organizer's dates say otherwise. */
export function registrationWindow(dates: TimelineDate[], now: number): RegistrationWindow {
  const closes = dates.find((d) => d.kind === "registration_closes");
  if (closes && isDone(closes, now)) return { state: "closed" };
  const opens = dates.find((d) => d.kind === "registration_opens");
  if (opens && now < Date.parse(opens.at)) return { state: "upcoming", opensAt: opens.at };
  return { state: "open" };
}

/* ------------------------------------------------------------------ */
/*  Ready-made date sets (FR-TYPE-19)                                 */
/* ------------------------------------------------------------------ */

/** A row in the organizer form. `date` is "YYYY-MM-DD" and `time` "HH:mm", both SLT. */
export type KeyDateDraft = { id: string; kind: KeyDateKind; title: string; date: string; time: string };
export type KeyDatePreset = Pick<KeyDateDraft, "kind" | "title">;

const p = m.presets;
const opens: KeyDatePreset = { kind: "registration_opens", title: p.registrationOpens };
const closes: KeyDatePreset = { kind: "registration_closes", title: p.registrationCloses };

const PRESETS: Record<string, KeyDatePreset[]> = {
  hackathons: [
    opens,
    closes,
    { kind: "deadline", title: p.proposalDeadline },
    { kind: "other", title: p.workshop },
    { kind: "other", title: p.resultsAnnounced },
    { kind: "deadline", title: p.prototypeDeadline },
    { kind: "other", title: p.finalistsAnnounced },
    { kind: "main_event", title: p.final },
  ],
  conferences: [opens, { kind: "other", title: p.speakersAnnounced }, { kind: "deadline", title: p.earlyBirdEnds }, closes, { kind: "main_event", title: p.eventDay }],
  "career-fairs": [opens, { kind: "deadline", title: p.cvDeadline }, closes, { kind: "main_event", title: p.eventDay }],
};

export function presetFor(type: string): KeyDatePreset[] {
  return PRESETS[type] ?? [opens, closes, { kind: "main_event", title: p.eventDay }];
}

/** Rows of the set the form doesn't have yet. A kind that may appear once counts as used by kind. */
export function unusedPresets(type: string, rows: KeyDateDraft[]): KeyDatePreset[] {
  return presetFor(type).filter((preset) => !rows.some((row) =>
    preset.kind === "deadline" || preset.kind === "other" ? row.title.trim() === preset.title : row.kind === preset.kind));
}

export type KeyDateInputRow = { id: string; kind: KeyDateKind; title: string; at: string; has_time: boolean };

/**
 * Form rows to what the server stores: named rows with a date. The main event takes the event's
 * last day, and alone it says nothing the event doesn't, so it isn't stored by itself.
 */
export function keyDatesFromDraft(rows: KeyDateDraft[], endsAt: string): KeyDateInputRow[] {
  const out = rows.flatMap((row): KeyDateInputRow[] => {
    const title = row.title.trim();
    if (!title) return [];
    if (row.kind === "main_event") {
      return endsAt ? [{ id: row.id, kind: row.kind, title, at: lastDay(endsAt), has_time: false }] : [];
    }
    if (!row.date) return [];
    return [{ id: row.id, kind: row.kind, title, at: `${row.date}T${row.time || "00:00"}:00+05:30`, has_time: Boolean(row.time) }];
  });
  return out.every((row) => row.kind === "main_event") ? [] : out;
}

/** Stored rows back to form rows, in date order. */
export function keyDatesToDraft(rows: EventKeyDate[]): KeyDateDraft[] {
  return [...rows].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).map((row) => {
    const local = new Date(Date.parse(row.at) + SLT_OFFSET_MS).toISOString();
    return { id: row.id, kind: row.kind, title: row.title, date: local.slice(0, 10), time: row.has_time ? local.slice(11, 16) : "" };
  });
}
