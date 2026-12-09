import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: vi.fn() }));

import { createPublicClient } from "@/lib/supabase/public";
import { listPageSitemapRows } from "./sitemap-queries";

/** A stand-in for the Supabase query builder: every step returns itself, `range` returns the data. */
function useFakeDb(range: ReturnType<typeof vi.fn>) {
  const chain: Record<string, unknown> = {};
  for (const step of ["select", "eq", "order"]) chain[step] = () => chain;
  chain.range = range;
  vi.mocked(createPublicClient).mockReturnValue({ from: () => chain } as never);
}

const row = (n: number) => ({ handle: `page_${n}`, updated_at: "2026-12-01T00:00:00Z" });
const rows = (count: number, start = 0) => Array.from({ length: count }, (_, i) => row(start + i));

beforeEach(() => {
  vi.mocked(createPublicClient).mockReset();
});

describe("listPageSitemapRows (FR-SEO-5)", () => {
  it("maps columns and reads pages of 100 until a short page", async () => {
    const range = vi
      .fn()
      .mockResolvedValueOnce({ data: rows(100), error: null })
      .mockResolvedValueOnce({ data: rows(5, 100), error: null });
    useFakeDb(range);
    const result = await listPageSitemapRows();
    expect(result).toHaveLength(105);
    expect(result[0]).toEqual({ handle: "page_0", updatedAt: "2026-12-01T00:00:00Z" });
    expect(range).toHaveBeenNthCalledWith(1, 0, 99);
    expect(range).toHaveBeenNthCalledWith(2, 100, 199);
  });

  it("returns an empty list when there are no approved pages", async () => {
    useFakeDb(vi.fn().mockResolvedValue({ data: [], error: null }));
    expect(await listPageSitemapRows()).toEqual([]);
  });

  it("throws on a database error so the last good sitemap keeps being served", async () => {
    useFakeDb(vi.fn().mockResolvedValue({ data: null, error: { message: "boom" } }));
    await expect(listPageSitemapRows()).rejects.toThrow("boom");
  });
});
