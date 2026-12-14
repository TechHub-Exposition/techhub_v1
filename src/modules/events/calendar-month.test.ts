import { describe, expect, it } from "vitest";
import { addMonths, buildMonthGrid, buildYearGrid, currentSltMonth, monthParam, monthRange, parseMonthParam, sltDayKey } from "./calendar-month";

const now = new Date("2026-12-13T04:00:00Z");

describe("calendar month helpers", () => {
  it("keys days in Sri Lanka time", () => {
    expect(sltDayKey("2026-12-20T18:29:00Z")).toBe("2026-12-20");
    expect(sltDayKey("2026-12-20T18:30:00Z")).toBe("2026-12-21");
  });

  it("finds the current month in Sri Lanka time", () => {
    expect(currentSltMonth(new Date("2026-12-31T18:30:00Z"))).toEqual({ year: 2027, month: 1 });
  });

  it("parses YYYY-MM within 24 months and rejects the rest", () => {
    expect(parseMonthParam("2027-03", now)).toEqual({ year: 2027, month: 3 });
    expect(parseMonthParam("2028-12", now)).toEqual({ year: 2028, month: 12 });
    expect(parseMonthParam("2029-01", now)).toBeNull();
    expect(parseMonthParam("2026-13", now)).toBeNull();
    expect(parseMonthParam("2026-1", now)).toBeNull();
  });

  it("steps across years and formats the param", () => {
    expect(addMonths({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(addMonths({ year: 2027, month: 1 }, -1)).toEqual({ year: 2026, month: 12 });
    expect(monthParam({ year: 2027, month: 1 })).toBe("2027-01");
  });

  it("spans Sri Lanka midnight to midnight", () => {
    expect(monthRange({ year: 2026, month: 12 })).toEqual({ start: "2026-11-30T18:30:00.000Z", end: "2026-12-31T18:30:00.000Z" });
  });

  it("builds Monday-first whole weeks", () => {
    const grid = buildMonthGrid({ year: 2026, month: 12 }); // 1 Dec 2026 is a Tuesday
    expect(grid).toHaveLength(35);
    expect(grid[0]).toEqual({ key: "2026-11-30", day: 30, inMonth: false });
    expect(grid[1]).toEqual({ key: "2026-12-01", day: 1, inMonth: true });
    expect(grid.filter((c) => c.inMonth)).toHaveLength(31);
  });
});

describe("year heatmap", () => {
  it("uses Monday-first weeks and includes the final day", () => {
    const { dates, weeks } = buildYearGrid(2026);
    expect(dates).toHaveLength(365);
    expect(weeks).toBe(53);
    expect(dates[0]).toEqual({ key: "2026-01-01", week: 0, weekday: 3 });
    expect(dates.at(-1)).toEqual({ key: "2026-12-31", week: 52, weekday: 3 });
  });

  it("keeps Leap Day and the extra week when January starts on Sunday", () => {
    const { dates, weeks } = buildYearGrid(2012);
    expect(dates).toHaveLength(366);
    expect(dates[59].key).toBe("2012-02-29");
    expect(weeks).toBe(54);
    expect(dates.at(-1)?.week).toBe(53);
  });
});
