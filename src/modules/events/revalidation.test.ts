import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("./indexnow", () => ({ pingIndexNow: vi.fn() }));

import { revalidatePath } from "next/cache";
import { pingIndexNow } from "./indexnow";
import { revalidatePublishedEvent } from "./revalidation";

const revalidatePathMock = vi.mocked(revalidatePath);
const pingMock = vi.mocked(pingIndexNow);

/** Concrete-path revalidations only; the route-pattern ones for landing pages have their own test. */
const concretePaths = () => revalidatePathMock.mock.calls.filter(([, type]) => type === undefined);

beforeEach(() => {
  revalidatePathMock.mockClear();
  pingMock.mockClear();
});

describe("revalidatePublishedEvent (FR-VER-2, FR-VER-3)", () => {
  it("always refreshes the landing feed, the bare search page and /explore", () => {
    revalidatePublishedEvent();
    expect(concretePaths()).toEqual([["/"], ["/search/browse"], ["/explore"]]);
  });

  it("refreshes the event page and host page for a single publish", () => {
    revalidatePublishedEvent({ slug: "ai-meetup-2026-12-10", pageHandle: "gdg-colombo" });
    expect(concretePaths()).toEqual([
      ["/"],
      ["/search/browse"],
      ["/explore"],
      ["/e/ai-meetup-2026-12-10"],
      ["/p/gdg-colombo"],
    ]);
  });

  it("deduplicates slugs and page handles, ignoring empty values", () => {
    revalidatePublishedEvent({
      slug: "one",
      slugs: ["one", "two", ""],
      pageHandle: "page",
      pageHandles: ["page", "other", ""],
    });
    expect(concretePaths()).toEqual([
      ["/"],
      ["/search/browse"],
      ["/explore"],
      ["/e/one"],
      ["/e/two"],
      ["/p/page"],
      ["/p/other"],
    ]);
  });

  it("refreshes submitter profiles (/u/[handle] is ISR since #69)", () => {
    revalidatePublishedEvent({ profileHandle: "nimali", profileHandles: ["nimali", "kasun", ""] });
    expect(concretePaths()).toEqual([["/"], ["/search/browse"], ["/explore"], ["/u/nimali"], ["/u/kasun"]]);
  });
});

describe("IndexNow ping (FR-SEO-14)", () => {
  it("submits the event and page URLs once, but not noindex profiles", () => {
    revalidatePublishedEvent({ slug: "ai-meetup-2026-12-10", pageHandle: "gdg", profileHandle: "sam" });
    expect(pingMock).toHaveBeenCalledTimes(1);
    expect([...pingMock.mock.calls[0][0]]).toEqual(["/", "/e/ai-meetup-2026-12-10", "/p/gdg"]);
    // The slugs are passed too, so the ping can add the event's landing pages.
    expect([...(pingMock.mock.calls[0][1] ?? [])]).toEqual(["ai-meetup-2026-12-10"]);
  });
});

describe("landing page revalidation (FR-SEO-8, NFR-SEO-3)", () => {
  it("refreshes every landing route pattern on any publish change", () => {
    revalidatePublishedEvent({ slug: "ai-meetup-2026-12-10" });
        const patterns = revalidatePathMock.mock.calls.filter(([p, type]) => type === "page" && p !== "/sitemaps/[name]" && !p.startsWith("/calendar")).map(([p]) => p);
    expect(patterns).toEqual([
      "/events/in/[city]",
      "/events/topic/[topic]",
      "/events/[type]",
      "/events/[type]/[subtype]",
      "/events/[type]/in/[city]",
      "/events/[type]/in/[city]/[month]",
      "/i/[slug]",
    ]);
  });
});

describe("calendar revalidation", () => {
  it("refreshes the current month and every month page on any publish change", () => {
    revalidatePublishedEvent({ slug: "ai-meetup-2026-12-10" });
    expect(revalidatePathMock).toHaveBeenCalledWith("/calendar", "page");
    expect(revalidatePathMock).toHaveBeenCalledWith("/calendar/[month]", "page");
  });
});

describe("sitemap revalidation (FR-SEO-5, NFR-SEO-3)", () => {
  it("refreshes the sitemap route on any publish change", () => {
    revalidatePublishedEvent({ slug: "ai-meetup-2026-12-10" });
    expect(revalidatePathMock).toHaveBeenCalledWith("/sitemaps/[name]", "page");
  });
});
