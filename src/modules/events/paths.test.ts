import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ogImageForType } from "./paths";

describe("ogImageForType (FR-SEO-3)", () => {
  const types = ["meetups", "workshops", "hackathons", "conferences", "career-fairs", "webinars", "networking", "exhibitions"];

  it("points every event type at a static image that exists in public/og", () => {
    for (const type of types) {
      const url = ogImageForType(type);
      expect(url).toBe(`/og/${type}.png`);
      expect(existsSync(path.join(process.cwd(), "public", url))).toBe(true);
    }
  });

  it("falls back to the default image for no type or an unknown one", () => {
    expect(ogImageForType(undefined)).toBe("/og/default.png");
    expect(ogImageForType("not-a-type")).toBe("/og/default.png");
    expect(existsSync(path.join(process.cwd(), "public/og/default.png"))).toBe(true);
  });
});
