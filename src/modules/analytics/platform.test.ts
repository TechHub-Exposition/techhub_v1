import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createUserClient } from "@/lib/supabase/server";
import { getPlatformStats } from "./platform";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createUserClient: vi.fn() }));

const stats = {
  accounts: {
    total: 10, new_30d: 4, active_30d: 7, student: 5, organiser: 1, professional: 1, other: 1,
    undisclosed: 1, setup_unfinished: 1,
  },
  roles: { admins: 2, approved_organisers: 3 },
  pages: {
    total: 4, approved: 3, pending: 1, rejected: 0, verified: 2, university_club: 2, company: 1,
    community: 1, event_series: 0,
  },
  page_team: { owners: 2, admins: 3 },
  events: { total: 6, upcoming: 1, held: 1, cancelled: 1, pending: 1, rejected: 1, removed: 1 },
  engagement: { interested: 8, going: 5, comments: 2, follows: 9 },
};

const rpc = vi.fn();
beforeEach(() => {
  vi.mocked(createUserClient).mockResolvedValue({ rpc } as unknown as Awaited<ReturnType<typeof createUserClient>>);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

it("returns the totals from the admin RPC", async () => {
  rpc.mockResolvedValue({ data: stats, error: null });
  expect(await getPlatformStats()).toEqual(stats);
  expect(rpc).toHaveBeenCalledWith("admin_platform_stats");
});

it("returns null, not zeros, when the RPC fails or its shape changed", async () => {
  rpc.mockResolvedValueOnce({ data: null, error: { code: "42501" } });
  expect(await getPlatformStats()).toBeNull();
  rpc.mockResolvedValueOnce({ data: { ...stats, page_team: {} }, error: null });
  expect(await getPlatformStats()).toBeNull();
});
