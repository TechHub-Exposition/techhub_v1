import { describe, expect, it } from "vitest";
import { readFeedReturn } from "./feed-return";

describe("Returning to the feed", () => {
  const url = "https://example.test/feed?mode=online";
  const saved = { url, slug: "meetup", top: -35, view: "list", pages: 2 };

  it("preserves the card offset and view only for the same filtered URL", () => {
    expect(readFeedReturn({ feedReturn: saved }, url)).toEqual(saved);
    expect(readFeedReturn({ feedReturn: saved }, url + "&price=free")).toBeNull();
  });

  it("bounds automatic requests on deep feeds", () => {
    expect(readFeedReturn({ feedReturn: { ...saved, pages: 30 } }, url)?.pages).toBe(5);
  });

  it.each([null, {}, { ...saved, pages: -1 }, { ...saved, top: Infinity }, { ...saved, view: "invalid" }])(
    "ignores missing or malformed navigation state", (feedReturn) => {
      expect(readFeedReturn({ feedReturn }, url)).toBeNull();
    },
  );
});
