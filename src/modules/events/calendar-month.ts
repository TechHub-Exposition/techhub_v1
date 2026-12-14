/** Month maths for /calendar, all in Sri Lanka time (UTC+05:30, no DST). Pure: no I/O. */

export type CalendarMonth = { year: number; month: number };
export type CalendarCell = { key: string; day: number; inMonth: boolean };

const SLT_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
/** Month pages outside this window 404, so crawlers can't mint unlimited cached pages (KV budget). */
export const MONTH_WINDOW = 24;

const dayKeyFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo", year: "numeric", month: "2-digit", day: "2-digit" });

/** "2026-12-20" for an instant, in Sri Lanka time. */
export function sltDayKey(iso: string | Date): string {
  return dayKeyFormat.format(typeof iso === "string" ? new Date(iso) : iso);
}

export function currentSltMonth(now = new Date()): CalendarMonth {
  const [year, month] = sltDayKey(now).split("-").map(Number);
  return { year, month };
}

export function monthParam({ year, month }: CalendarMonth): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function addMonths({ year, month }: CalendarMonth, delta: number): CalendarMonth {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

function monthIndex({ year, month }: CalendarMonth): number {
  return year * 12 + month - 1;
}

/** Whether a month page may render: within MONTH_WINDOW months of the current one. */
export function isMonthInWindow(target: CalendarMonth, now = new Date()): boolean {
  return Math.abs(monthIndex(target) - monthIndex(currentSltMonth(now))) <= MONTH_WINDOW;
}

/** Parses "YYYY-MM" from the URL; null when malformed or outside the window. */
export function parseMonthParam(value: string, now = new Date()): CalendarMonth | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value);
  if (!match) return null;
  const target = { year: Number(match[1]), month: Number(match[2]) };
  return isMonthInWindow(target, now) ? target : null;
}

/** UTC instants of Sri Lanka midnight on the 1st of this month and of the next. */
export function monthRange(target: CalendarMonth): { start: string; end: string } {
  const next = addMonths(target, 1);
  const start = Date.UTC(target.year, target.month - 1, 1) - SLT_OFFSET_MS;
  const end = Date.UTC(next.year, next.month - 1, 1) - SLT_OFFSET_MS;
  return { start: new Date(start).toISOString(), end: new Date(end).toISOString() };
}

/** Whole weeks, Monday first, covering the month; days outside it are marked. */
export function buildMonthGrid(target: CalendarMonth): CalendarCell[] {
  const first = new Date(Date.UTC(target.year, target.month - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(Date.UTC(target.year, target.month, 0)).getUTCDate();
  const total = Math.ceil((lead + daysInMonth) / 7) * 7;
  const cells: CalendarCell[] = [];
  for (let i = 0; i < total; i++) {
    const date = new Date(Date.UTC(target.year, target.month - 1, 1 + i - lead));
    cells.push({
      key: date.toISOString().slice(0, 10),
      day: date.getUTCDate(),
      inMonth: date.getUTCMonth() === target.month - 1,
    });
  }
  return cells;
}

/** Monday-first columns of the year chart, including partial first and last weeks. */
export function buildYearGrid(year: number) {
  const start = Date.UTC(year, 0, 1);
  const offset = (new Date(start).getUTCDay() + 6) % 7;
  const length = (Date.UTC(year + 1, 0, 1) - start) / 86400000;
  const dates = Array.from({ length }, (_, index) => {
    const key = new Date(start + index * 86400000).toISOString().slice(0, 10);
    return { key, week: Math.floor((index + offset) / 7), weekday: (index + offset) % 7 };
  });
  return { dates, weeks: Math.ceil((length + offset) / 7) };
}
