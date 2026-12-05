import { describe, expect, it } from "vitest";
import { splitUpcomingPast, submissionStatus, type HostedEvent } from "./lists";

const ev = (slug: string, startsAt: string, endsAt: string): HostedEvent => ({
  slug,
  title: slug,
  startsAt,
  endsAt,
  city: null,
  mode: "online",
});

describe("splitUpcomingPast (FR-PRO-1)", () => {
  const now = new Date("2026-12-10T00:00:00Z");
  const events = [
    ev("past-old", "2026-01-01T10:00:00Z", "2026-01-01T12:00:00Z"),
    ev("future-late", "2027-02-01T10:00:00Z", "2027-02-01T12:00:00Z"),
    ev("past-recent", "2026-12-01T10:00:00Z", "2026-12-01T12:00:00Z"),
    ev("running-now", "2026-12-09T10:00:00Z", "2026-12-11T12:00:00Z"),
    ev("future-soon", "2026-12-20T10:00:00Z", "2026-12-20T12:00:00Z"),
  ];

  it("lists upcoming soonest first, including events still running", () => {
    expect(splitUpcomingPast(events, now).upcoming.map((e) => e.slug)).toEqual([
      "running-now",
      "future-soon",
      "future-late",
    ]);
  });

  it("lists past most recent first", () => {
    expect(splitUpcomingPast(events, now).past.map((e) => e.slug)).toEqual(["past-recent", "past-old"]);
  });
});

describe("submissionStatus (FR-AUTH-7)", () => {
  const base = { cancelled_at: null, removed_at: null };
  it("maps the stored status", () => {
    expect(submissionStatus({ ...base, status: "pending" })).toBe("pending");
    expect(submissionStatus({ ...base, status: "approved" })).toBe("approved");
    expect(submissionStatus({ ...base, status: "rejected" })).toBe("rejected");
  });
  it("shows a cancelled event as cancelled, though its status stays approved", () => {
    expect(submissionStatus({ status: "approved", cancelled_at: "2026-12-01T00:00:00Z", removed_at: null })).toBe(
      "cancelled",
    );
  });
  it("shows an unpublished event as removed, not pending", () => {
    expect(submissionStatus({ status: "pending", cancelled_at: null, removed_at: "2026-12-01T00:00:00Z" })).toBe(
      "removed",
    );
  });
});
