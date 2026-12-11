import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: vi.fn() }));

import { createPublicClient } from "@/lib/supabase/public";
import { listLandingIntroWords, listSitemapEvents } from "./sitemap-queries";

/** A stand-in for the Supabase query builder: every step returns itself, `range` returns the data. */
function useFakeDb(range: ReturnType<typeof vi.fn>) {
  const chain: Record<string, unknown> = {};
  for (const step of ["select", "eq", "is", "in", "order"]) chain[step] = () => chain;
  chain.range = range;
  vi.mocked(createPublicClient).mockReturnValue({ from: () => chain } as never);
}

const row = (n: number) => ({
  slug: `e-${n}`,
  type: "meetups",
  subtype: null,
  city: "colombo",
  topics: ["ai"],
  mode: "in_person",
  starts_at: "2026-12-20T10:00:00+05:30",
  ends_at: "2026-12-20T13:00:00+05:30",
  updated_at: "2026-12-01T00:00:00Z",
  cancelled_at: null,
  cover_path: null as string | null,
  institution: null,
});
const rows = (count: number, start = 0) => Array.from({ length: count }, (_, i) => row(start + i));

beforeEach(() => {
  vi.mocked(createPublicClient).mockReset();
});

describe("listSitemapEvents (FR-SEO-5)", () => {
  it("maps database columns to records", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.example.co");
    const range = vi.fn().mockResolvedValue({
      data: [{ ...row(1), institution: { slug: "uom" }, cancelled_at: "2026-12-02T00:00:00Z", topics: null, cover_path: "event-covers/e-1.webp" }],
      error: null,
    });
    useFakeDb(range);
    expect(await listSitemapEvents()).toEqual([
      {
        slug: "e-1",
        type: "meetups",
        subtype: null,
        city: "colombo",
        topics: [],
        mode: "in_person",
        institutionSlug: "uom",
        startsAt: "2026-12-20T10:00:00+05:30",
        endsAt: "2026-12-20T13:00:00+05:30",
        updatedAt: "2026-12-01T00:00:00Z",
        cancelled: true,
        imageUrl: "https://db.example.co/storage/v1/object/public/event-covers/e-1.webp",
      },
    ]);
    vi.unstubAllEnvs();
  });

  it("reads pages of 100 until a short page", async () => {
    const range = vi
      .fn()
      .mockResolvedValueOnce({ data: rows(100), error: null })
      .mockResolvedValueOnce({ data: rows(30, 100), error: null });
    useFakeDb(range);
    expect(await listSitemapEvents()).toHaveLength(130);
    expect(range).toHaveBeenNthCalledWith(1, 0, 99);
    expect(range).toHaveBeenNthCalledWith(2, 100, 199);
    expect(range).toHaveBeenCalledTimes(2);
  });

  it("returns an empty list when there are no events", async () => {
    useFakeDb(vi.fn().mockResolvedValue({ data: [], error: null }));
    expect(await listSitemapEvents()).toEqual([]);
  });

  it("throws on a database error so the last good sitemap keeps being served", async () => {
    useFakeDb(vi.fn().mockResolvedValue({ data: null, error: { message: "boom" } }));
    await expect(listSitemapEvents()).rejects.toThrow("boom");
  });

  it("stops at the page cap and logs it", async () => {
    const range = vi.fn().mockResolvedValue({ data: rows(100), error: null });
    useFakeDb(range);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await listSitemapEvents()).toHaveLength(4500);
    expect(range).toHaveBeenCalledTimes(45);
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });
});

describe("listLandingIntroWords", () => {
  it("returns the word count of each intro, keyed by facet and key", async () => {
    const range = vi.fn().mockResolvedValue({
      data: [{ facet: "type", key: "meetups", intro_md: "one two three" }],
      error: null,
    });
    useFakeDb(range);
    const words = await listLandingIntroWords();
    expect(words.get("type:meetups")).toBe(3);
    expect(range).toHaveBeenCalledWith(0, 99);
  });

  it("throws on a database error", async () => {
    useFakeDb(vi.fn().mockResolvedValue({ data: null, error: { message: "nope" } }));
    await expect(listLandingIntroWords()).rejects.toThrow("nope");
  });
});
