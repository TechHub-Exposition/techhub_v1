import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("./indexnow", () => ({ pingIndexNow: vi.fn() }));

import { revalidatePath } from "next/cache";
import { pingIndexNow } from "./indexnow";
import { revalidatePublishedEvent } from "./revalidation";

const revalidatePathMock = vi.mocked(revalidatePath);
const pingMock = vi.mocked(pingIndexNow);

beforeEach(() => {
  revalidatePathMock.mockClear();
  pingMock.mockClear();
});

describe("revalidatePublishedEvent (FR-VER-2, FR-VER-3)", () => {
  it("always refreshes the landing feed", () => {
    revalidatePublishedEvent();
    expect(revalidatePathMock).toHaveBeenCalledTimes(1);
    expect(revalidatePathMock).toHaveBeenCalledWith("/");
  });

  it("refreshes the event page and host page for a single publish", () => {
    revalidatePublishedEvent({ slug: "ai-meetup-2026-12-10", pageHandle: "gdg-colombo" });
    expect(revalidatePathMock.mock.calls).toEqual([
      ["/"],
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
    expect(revalidatePathMock.mock.calls).toEqual([
      ["/"],
      ["/e/one"],
      ["/e/two"],
      ["/p/page"],
      ["/p/other"],
    ]);
  });

  it("refreshes submitter profiles (/u/[handle] is ISR since #69)", () => {
    revalidatePublishedEvent({ profileHandle: "nimali", profileHandles: ["nimali", "kasun", ""] });
    expect(revalidatePathMock.mock.calls).toEqual([["/"], ["/u/nimali"], ["/u/kasun"]]);
  });
});

describe("IndexNow ping (FR-SEO-14)", () => {
  it("submits the event and page URLs once, but not noindex profiles", () => {
    revalidatePublishedEvent({ slug: "ai-meetup-2026-12-10", pageHandle: "gdg", profileHandle: "sam" });
    expect(pingMock).toHaveBeenCalledTimes(1);
    expect([...pingMock.mock.calls[0][0]]).toEqual(["/", "/e/ai-meetup-2026-12-10", "/p/gdg"]);
  });
});
