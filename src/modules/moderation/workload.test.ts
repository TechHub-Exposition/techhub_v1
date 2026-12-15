import { expect, it, vi } from "vitest";
import { createUserClient } from "@/lib/supabase/server";
import { getQueueCounts } from "./workload";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createUserClient: vi.fn() }));

it("keeps true zeroes and counts above the page limit when one queue fails", async () => {
  const eq = vi.fn()
    .mockResolvedValueOnce({ count: 0, error: null })
    .mockResolvedValueOnce({ count: 127, error: null })
    .mockResolvedValueOnce({ count: null, error: { code: "timeout" } });
  const select = vi.fn(() => ({ eq }));
  vi.mocked(createUserClient).mockResolvedValue({ from: () => ({ select }) } as unknown as Awaited<ReturnType<typeof createUserClient>>);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await getQueueCounts()).toEqual({ pages: 0, organisers: 127, reports: null });
    expect(select).toHaveBeenCalledWith("id", { head: true, count: "exact" });
    expect(eq.mock.calls).toEqual([["status", "pending"], ["status", "open"], ["status", "open"]]);
    expect(log).toHaveBeenCalledWith("Admin workload unavailable", "reports", "timeout");
  } finally {
    log.mockRestore();
  }
});
