import { describe, expect, it } from "vitest";
import robots from "./robots";

describe("robots.txt (FR-SEO-6)", () => {
  const out = robots();
  const rule = Array.isArray(out.rules) ? out.rules[0] : out.rules;

  it("allows public routes and disallows private ones", () => {
    expect(rule.allow).toBe("/");
    expect(rule.disallow).toEqual(["/admin", "/me", "/submit", "/api", "/search"]);
  });

  it("points at the sitemap index on the production origin", () => {
    expect(out.sitemap).toBe("https://techhub.exposition.lk/sitemap.xml");
  });
});
