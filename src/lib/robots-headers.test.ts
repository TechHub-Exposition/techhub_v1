import { describe, expect, it } from "vitest";
import { robotsHeaders } from "./robots-headers";

const NOINDEX = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];

describe("robotsHeaders", () => {
  it("lets production be indexed", () => {
    expect(robotsHeaders("https://techhub.exposition.lk")).toEqual([]);
    expect(robotsHeaders("https://techhub.exposition.lk/")).toEqual([]);
  });

  it("marks dev, previews and local as noindex", () => {
    expect(robotsHeaders("https://techhub-dev.techhub-exposition.workers.dev")).toEqual(NOINDEX);
    expect(robotsHeaders("http://localhost:3000")).toEqual(NOINDEX);
    expect(robotsHeaders("http://techhub.exposition.lk")).toEqual(NOINDEX);
    expect(robotsHeaders("https://techhub.exposition.lk.evil.example")).toEqual(NOINDEX);
  });

  it("fails closed when the site URL is missing or invalid", () => {
    expect(robotsHeaders(undefined)).toEqual(NOINDEX);
    expect(robotsHeaders("not a url")).toEqual(NOINDEX);
  });
});
