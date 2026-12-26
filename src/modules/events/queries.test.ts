import { describe, expect, it, vi, Mock } from "vitest";
import { getCalendarCounts, getCalendarEvents, getUpcomingFeed, listUpcomingEvents } from "./queries";
import { createPublicClient } from "@/lib/supabase/public";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/public", () => ({
  createPublicClient: vi.fn(),
}));

interface RawEventRow {
  slug: string;
  title: string;
  starts_at: string;
  auto_approved: boolean;
  host_page: { name: string; verified: boolean } | null;
  submitter: { display_name: string | null; verified: boolean } | null;
}

describe("listUpcomingEvents (FR-VER-1)", () => {
  let mockRows: RawEventRow[] = [];

  const mockSupabase = {
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    gt: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    // The comment embed's per-event cap ({ referencedTable }) keeps chaining; the page limit ends it.
    limit: vi.fn().mockImplementation(function (this: unknown, _n: number, opts?: { referencedTable?: string }) {
      return opts?.referencedTable ? this : { data: mockRows, error: null };
    }),
    // The cards' key dates query ends in .in().
    in: vi.fn().mockResolvedValue({ data: [], error: null }),
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
  };

  it("correctly maps hostVerified for page-hosted events", async () => {
    (createPublicClient as Mock).mockReturnValue(mockSupabase);
    mockRows = [
      {
        slug: "event-1",
        title: "Event 1",
        starts_at: "2026-12-10T00:00:00Z",
        auto_approved: true,
        host_page: { name: "GDG Colombo", verified: true },
        submitter: { display_name: "User 1", verified: false },
      },
      {
        slug: "event-2",
        title: "Event 2",
        starts_at: "2026-12-11T00:00:00Z",
        auto_approved: true,
        host_page: { name: "Unverified Page", verified: false },
        submitter: { display_name: "User 2", verified: true },
      },
    ];

    const events = await listUpcomingEvents();
    expect(events[0].hostName).toBe("GDG Colombo");
    expect(events[0].hostVerified).toBe(true);
    expect(events[1].hostName).toBe("Unverified Page");
    expect(events[1].hostVerified).toBe(false);
  });

  it("correctly maps hostVerified for profile-submitted events (no host page)", async () => {
    (createPublicClient as Mock).mockReturnValue(mockSupabase);
    mockRows = [
      {
        slug: "event-3",
        title: "Event 3",
        starts_at: "2026-12-12T00:00:00Z",
        auto_approved: true,
        host_page: null,
        submitter: { display_name: "Verified User", verified: true },
      },
      {
        slug: "event-4",
        title: "Event 4",
        starts_at: "2026-12-13T00:00:00Z",
        auto_approved: true,
        host_page: null,
        submitter: { display_name: "Unverified User", verified: false },
      },
    ];

    const events = await listUpcomingEvents();
    expect(events[0].hostName).toBe("Verified User");
    expect(events[0].hostVerified).toBe(true);
    expect(events[1].hostName).toBe("Unverified User");
    expect(events[1].hostVerified).toBe(false);
  });

  it("handles events with no host or submitter", async () => {
    (createPublicClient as Mock).mockReturnValue(mockSupabase);
    mockRows = [
      {
        slug: "event-5",
        title: "Event 5",
        starts_at: "2026-12-14T00:00:00Z",
        auto_approved: true,
        host_page: null,
        submitter: null,
      },
    ];

    const events = await listUpcomingEvents();
    expect(events[0].hostName).toBeNull();
    expect(events[0].hostVerified).toBe(false);
  });

  it("filters out cancelled and removed events", async () => {
    (createPublicClient as Mock).mockReturnValue(mockSupabase);
    await listUpcomingEvents();
    expect(mockSupabase.is).toHaveBeenCalledWith("cancelled_at", null);
    expect(mockSupabase.is).toHaveBeenCalledWith("removed_at", null);
  });

  it("still loads the feed before the key dates migration has run, but not on other errors (FR-TYPE-20)", async () => {
    (createPublicClient as Mock).mockReturnValue(mockSupabase);
    mockRows = [{ slug: "event-1", title: "Event", starts_at: "2026-12-10T00:00:00Z", auto_approved: false, host_page: null, submitter: null }];
    mockSupabase.in.mockResolvedValueOnce({ data: null, error: { code: "PGRST205", message: "Could not find the table" } });
    expect((await getUpcomingFeed()).events).toHaveLength(1);

    mockSupabase.in.mockResolvedValueOnce({ data: null, error: { code: "57014", message: "statement timeout" } });
    await expect(getUpcomingFeed()).rejects.toThrow("statement timeout");
  });

  it("ranks by engagement and paginates ties using the last visible slug (FR-DISC-12)", async () => {
    (createPublicClient as Mock).mockReturnValue(mockSupabase);
    const startsAt = "2026-12-10T00:00:00+00:00";
    const rows = Array.from({ length: 45 }, (_, index) => ({
      slug: `event-${String(index + 1).padStart(2, "0")}`,
      title: "Event",
      registration_mode: index === 0 ? "url" : "none",
      starts_at: startsAt,
      engagement_score: 2000001,
      auto_approved: false,
      host_page: index === 0 ? { id: "page-1", handle: "club", name: "Club", verified: false } : null,
      submitter: null,
    }));
    mockRows = rows.slice(0, 21);
    const first = await getUpcomingFeed();
    expect(first.events).toHaveLength(20);
    expect(first.events[0].hostPageId).toBe("page-1");
    expect(first.events[1].hostPageId).toBeNull();
    expect(first.events[0].registrationMode).toBe("url");
    expect(first.events[1].registrationMode).toBe("none");
    expect(first.nextCursor).toEqual({ score: 2000001, startsAt, slug: "event-20" });
    expect(mockSupabase.order.mock.calls.slice(-3)).toEqual([
      ["engagement_score", { ascending: false }],
      ["starts_at", { ascending: true }],
      ["slug", { ascending: true }],
    ]);

    mockRows = rows.slice(20, 41);
    const second = await getUpcomingFeed({}, first.nextCursor);
    expect(mockSupabase.or).toHaveBeenLastCalledWith(
      `engagement_score.lt.2000001,and(engagement_score.eq.2000001,starts_at.gt.${startsAt}),and(engagement_score.eq.2000001,starts_at.eq.${startsAt},slug.gt.event-20)`,
    );
    expect(second.nextCursor).toEqual({ score: 2000001, startsAt, slug: "event-40" });

    mockRows = rows.slice(40);
    const third = await getUpcomingFeed({}, second.nextCursor);
    expect([first.events.length, second.events.length, third.events.length]).toEqual([20, 20, 5]);
    expect([...first.events, ...second.events, ...third.events].map(({ slug }) => slug))
      .toEqual(rows.map(({ slug }) => slug));
    expect(third.nextCursor).toBeUndefined();
  });
});

describe("calendar pagination", () => {
  it("includes events after the API row cap in both the month and year", async () => {
    const rows = Array.from({ length: 101 }, (_, i) => ({
      slug: "event-" + i, starts_at: "2026-12-19T18:31:00Z", mode: "online",
    }));
    const query = {
      from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(),
      gte: vi.fn().mockReturnThis(), lt: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
      range: vi.fn((start: number, end: number) => ({ data: rows.slice(start, end + 1), error: null })),
    };
    (createPublicClient as Mock).mockReturnValue(query);
    const events = await getCalendarEvents({ start: "2026-12-01", end: "2027-01-01" });
    expect(events.map(e => e.slug)).toEqual(rows.map(e => e.slug));
    expect(await getCalendarCounts(2026)).toEqual({ "2026-12-20": 101 });
    expect(query.range.mock.calls).toEqual([[0, 99], [100, 199], [0, 99], [100, 199]]);
  });
});
