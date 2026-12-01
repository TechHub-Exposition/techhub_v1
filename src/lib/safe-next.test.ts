import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-next";

describe("safeNextPath (FR-AUTH-5)", () => {
  it.each([
    ["/submit", "/submit"],
    ["/e/some-event?x=1#top", "/e/some-event?x=1#top"],
    ["/me", "/me"],
  ])("keeps same-origin path %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it.each([
    null,
    undefined,
    "",
    "//evil.com",
    "/\\evil.com",
    "https://evil.com",
    "javascript:alert(1)",
    "evil.com",
    "/\tevil",
    "/foo\\bar",
  ])("rejects %s", (input) => {
    expect(safeNextPath(input as string | null | undefined)).toBe("/");
  });

  it("keeps percent-encoded CRLF encoded and same-origin", () => {
    const out = safeNextPath("/%0d%0aSet-Cookie:x");
    expect(out.startsWith("/")).toBe(true);
    expect(out).not.toMatch(/[\r\n]/);
  });
});
