import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { dateRange, getSiteAnalytics, shapeAnalytics } = await import("./cloudflare");

const NOW = new Date("2026-12-21T05:00:00Z");

describe("dateRange", () => {
  it("covers the last N UTC days including today", () => {
    expect(dateRange(7, NOW)).toEqual({ from: "2026-12-15", to: "2026-12-21" });
    expect(dateRange(30, NOW)).toEqual({ from: "2026-11-22", to: "2026-12-21" });
  });
});

describe("shapeAnalytics", () => {
  it("maps totals and ranked lists, dropping self-referrals and zero rows", () => {
    const data = shapeAnalytics(
      {
        total: [{ count: 120, sum: { visits: 80 } }],
        daily: [{ count: 10, sum: { visits: 7 }, dimensions: { date: "2026-12-20" } }],
        pages: [{ sum: { visits: 50 }, dimensions: { requestPath: "/" } }],
        referrers: [
          { sum: { visits: 40 }, dimensions: { refererHost: "" } },
          { sum: { visits: 30 }, dimensions: { refererHost: "techhub.exposition.lk" } },
          { sum: { visits: 9 }, dimensions: { refererHost: "www.linkedin.com" } },
          { sum: { visits: 0 }, dimensions: { refererHost: "x.com" } },
        ],
        countries: [{ sum: { visits: 70 }, dimensions: { countryName: "LK" } }],
      },
      { from: "2026-12-15", to: "2026-12-21" },
      "techhub.exposition.lk",
      NOW,
    );
    expect(data.visits).toBe(80);
    expect(data.pageViews).toBe(120);
    expect(data.daily).toEqual([{ date: "2026-12-20", visits: 7, pageViews: 10 }]);
    expect(data.pages).toEqual([{ label: "/", visits: 50 }]);
    expect(data.referrers).toEqual([
      { label: "", visits: 40 },
      { label: "www.linkedin.com", visits: 9 },
    ]);
    expect(data.countries).toEqual([{ label: "LK", visits: 70 }]);
    expect(data.devices).toEqual([]);
  });
});

describe("getSiteAnalytics", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("reports not_configured without the token, without calling Cloudflare", async () => {
    vi.stubEnv("CF_ANALYTICS_API_TOKEN", "");
    vi.stubEnv("CF_ANALYTICS_ACCOUNT_ID", "acc");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await getSiteAnalytics("7d", NOW)).toEqual({ ok: false, reason: "not_configured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the token as a bearer header and filters by the site host", async () => {
    vi.stubEnv("CF_ANALYTICS_API_TOKEN", "tok");
    vi.stubEnv("CF_ANALYTICS_ACCOUNT_ID", "acc");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://techhub.exposition.lk");
    const fetchMock = vi.fn(async () =>
      Response.json({ data: { viewer: { accounts: [{ total: [{ count: 3, sum: { visits: 2 } }] }] } }, errors: null }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await getSiteAnalytics("7d", NOW);
    expect(result.ok && result.data.visits).toBe(2);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    const sent = JSON.parse(init.body as string);
    expect(sent.variables).toEqual({ account: "acc", host: "techhub.exposition.lk", from: "2026-12-15", to: "2026-12-21" });
  });

  it("reports unavailable on a GraphQL error", async () => {
    vi.stubEnv("CF_ANALYTICS_API_TOKEN", "tok");
    vi.stubEnv("CF_ANALYTICS_ACCOUNT_ID", "acc");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://techhub.exposition.lk");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: null, errors: [{ message: "not authorized" }] })));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await getSiteAnalytics("7d", NOW)).toEqual({ ok: false, reason: "unavailable" });
  });
});
