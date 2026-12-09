import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { createPublicClient } from "@/lib/supabase/public";
import { listEventSitemapRows } from "./sitemap-queries";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: vi.fn() }));

/** A fake Supabase query builder: every filter returns itself, `range` returns the data. */
function fakeDb(range: Mock) {
  return {
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range,
  };
}

const row = (n: number) => ({ slug: `e-${n}`, type: "meetups", updated_at: "2026-12-01T00:00:00Z" });

describe("listEventSitemapRows", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reads pages of 100 until a short page", async () => {
    const range = vi
      .fn()
      .mockResolvedValueOnce({ data: Array.from({ length: 100 }, (_, i) => row(i)), error: null })
      .mockResolvedValueOnce({ data: [row(100), row(101)], error: null });
    (createPublicClient as Mock).mockReturnValue(fakeDb(range));

    const rows = await listEventSitemapRows();

    expect(rows).toHaveLength(102);
    expect(range).toHaveBeenCalledTimes(2);
    expect(range).toHaveBeenNthCalledWith(1, 0, 99);
    expect(range).toHaveBeenNthCalledWith(2, 100, 199);
    expect(rows[0]).toEqual({ slug: "e-0", type: "meetups", updatedAt: "2026-12-01T00:00:00Z" });
  });

  it("returns an empty list when there are no events", async () => {
    const range = vi.fn().mockResolvedValue({ data: [], error: null });
    (createPublicClient as Mock).mockReturnValue(fakeDb(range));
    expect(await listEventSitemapRows()).toEqual([]);
  });

  it("throws on a database error so the last good sitemap keeps being served", async () => {
    const range = vi.fn().mockResolvedValue({ data: null, error: { message: "boom" } });
    (createPublicClient as Mock).mockReturnValue(fakeDb(range));
    await expect(listEventSitemapRows()).rejects.toThrow("boom");
  });
});