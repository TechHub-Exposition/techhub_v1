import { describe, expect, it } from "vitest";
import { backTarget } from "./back-target";

const history = (...paths: string[]) => paths.map((path, i) => ({ url: `https://techhub.example${path}`, key: `k${i}` }));

describe("backTarget", () => {
  it("returns the page before the event", () => {
    expect(backTarget(history("/explore", "/?tab=free", "/e/a"), 2)).toBe("k1");
  });
  it("skips the event's own anchors and the sign-in pages", () => {
    expect(backTarget(history("/", "/e/a", "/login?next=/e/a", "/e/a", "/e/a#comments"), 4)).toBe("k0");
  });
  it("returns to another event, and ignores pages ahead", () => {
    expect(backTarget(history("/", "/e/a", "/e/b", "/search"), 2)).toBe("k1");
  });
  it("has nowhere to go when the event was opened directly", () => {
    expect(backTarget(history("/e/a", "/e/a#comments"), 1)).toBeNull();
    expect(backTarget([{ url: null, key: "x" }, ...history("/e/a")], 1)).toBeNull();
  });
});
