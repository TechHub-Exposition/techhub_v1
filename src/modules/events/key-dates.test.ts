import { describe, expect, it } from "vitest";
import {
  buildTimeline, keyDatesFromDraft, keyDatesToDraft, nextDate, registrationWindow, relativeDay, todayPosition, unusedPresets,
  type EventKeyDate, type KeyDateDraft,
} from "./key-dates";

const event = { startsAt: "2027-01-30T09:00:00+05:30", endsAt: "2027-01-30T18:00:00+05:30" };
const row = (kind: EventKeyDate["kind"], title: string, at: string, has_time = false): EventKeyDate => ({ id: title, kind, title, at, has_time });
const rows = [
  row("main_event", "Final", "2026-01-01T00:00:00+05:30"),
  row("registration_opens", "Registration opens", "2026-11-01T00:00:00+05:30"),
  row("registration_closes", "Registration closes", "2026-11-29T00:00:00+05:30"),
  row("other", "Workshop", "2027-01-09T00:00:00+05:30"),
];
const at = (iso: string) => Date.parse(iso);

describe("buildTimeline (FR-TYPE-20)", () => {
  it("orders dates and pins the main event to the event's start", () => {
    const dates = buildTimeline({ ...event, keyDates: rows });
    expect(dates.map((d) => d.title)).toEqual(["Registration opens", "Registration closes", "Workshop", "Final"]);
    expect(dates[3].at).toBe(event.startsAt);
  });

  it("is empty without key dates, and adds the entry deadline and the event itself", () => {
    expect(buildTimeline({ ...event, keyDates: [] })).toEqual([]);
    const details = { submission_deadline: "2027-01-13T17:00:00+05:30" };
    expect(buildTimeline({ ...event, keyDates: [], details }).map((d) => d.kind)).toEqual(["deadline", "main_event"]);
    const listed = [row("deadline", "Prototype deadline", "2027-01-13T00:00:00+05:30")];
    expect(buildTimeline({ ...event, keyDates: listed, details }).map((d) => d.title)).toEqual(["Prototype deadline", "Event day"]);
  });
});

describe("dates against now", () => {
  const dates = buildTimeline({ ...event, keyDates: rows });

  it("a date without a time lasts until the end of that day in Sri Lanka", () => {
    expect(nextDate(dates, at("2026-11-29T23:59:00+05:30"))?.title).toBe("Registration closes");
    expect(nextDate(dates, at("2026-11-30T00:00:00+05:30"))?.title).toBe("Workshop");
    expect(nextDate(dates, at("2027-01-30T12:00:00+05:30"))?.title).toBe("Final");
    expect(nextDate(dates, at("2027-01-30T18:00:00+05:30"))).toBeUndefined();
  });

  it("places today between the dots around it", () => {
    expect(todayPosition(dates, at("2026-10-01T00:00:00+05:30"))).toBeNull();
    expect(todayPosition(dates, at("2026-11-15T00:00:00+05:30"))).toBeCloseTo(25);
    expect(todayPosition(dates, at("2027-02-01T00:00:00+05:30"))).toBeNull();
  });

  it("opens and closes registration (FR-TYPE-21)", () => {
    expect(registrationWindow(dates, at("2026-10-31T12:00:00+05:30"))).toEqual({ state: "upcoming", opensAt: rows[1].at });
    expect(registrationWindow(dates, at("2026-11-29T23:00:00+05:30")).state).toBe("open");
    expect(registrationWindow(dates, at("2026-11-30T00:00:00+05:30")).state).toBe("closed");
    expect(registrationWindow([], 0).state).toBe("open");
  });

  it("counts calendar days in Sri Lanka", () => {
    const now = at("2026-12-26T23:30:00+05:30");
    expect(relativeDay("2026-12-26T23:59:00+05:30", now)).toBe("today");
    expect(relativeDay("2026-12-27T00:00:00+05:30", now)).toBe("tomorrow");
    expect(relativeDay("2026-12-31T00:00:00+05:30", now)).toBe("in 5 days");
    expect(relativeDay(event.startsAt, now)).toBe("in 5 weeks");
    expect(relativeDay("2027-04-24T00:00:00+05:30", now)).toBe("in 4 months");
  });
});

describe("organizer form rows (FR-TYPE-19)", () => {
  const draft = (over: Partial<KeyDateDraft>): KeyDateDraft => ({ id: "1", kind: "other", title: "Workshop", date: "2027-01-09", time: "", ...over });

  it("drops unfinished rows and a main event on its own", () => {
    const main = draft({ id: "2", kind: "main_event", title: "Final", date: "" });
    expect(keyDatesFromDraft([main, draft({ date: "" }), draft({ title: " " })], event.startsAt)).toEqual([]);
    expect(keyDatesFromDraft([main, draft({ time: "17:00" })], event.startsAt)).toEqual([
      { id: "2", kind: "main_event", title: "Final", at: event.startsAt, has_time: true },
      { id: "1", kind: "other", title: "Workshop", at: "2027-01-09T17:00:00+05:30", has_time: true },
    ]);
  });

  it("round-trips a stored row", () => {
    const [back] = keyDatesToDraft([row("other", "Workshop", "2027-01-08T18:30:00+00:00")]);
    expect(back).toMatchObject({ date: "2027-01-09", time: "" });
  });

  it("offers only the ready-made rows not used yet", () => {
    const left = unusedPresets("hackathons", [draft({}), draft({ kind: "registration_closes", title: "Entries close" })]);
    expect(left).toHaveLength(6);
    expect(left.map((x) => x.title)).not.toContain("Registration closes");
  });
});
