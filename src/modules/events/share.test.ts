import { describe, expect, it } from "vitest";
import { buildEventShareLinks, eventCanonicalUrl } from "./share";

describe("share links (FR-SHARE-1, FR-SHARE-2)", () => {
  it("builds a canonical event URL with no tracking parameters", () => {
    const url = eventCanonicalUrl("colombo-tech-meetup");
    expect(url).toBe("https://techhub.exposition.lk/e/colombo-tech-meetup");
    expect(new URL(url).search).toBe("");
  });

  it("builds WhatsApp, LinkedIn, and X share links encoding the canonical URL without tracking params", () => {
    const title = "Colombo Tech Meetup & Demo";
    const canonical = eventCanonicalUrl("colombo-tech-meetup");
    const links = buildEventShareLinks(title, canonical);

    expect(links.url).toBe(canonical);

    const whatsapp = new URL(links.whatsapp);
    expect(whatsapp.origin).toBe("https://wa.me");
    expect(whatsapp.searchParams.get("text")).toBe(`${title} ${canonical}`);
    expect(whatsapp.searchParams.get("text")).not.toContain("utm_");

    const linkedin = new URL(links.linkedin);
    expect(linkedin.origin).toBe("https://www.linkedin.com");
    expect(linkedin.pathname).toBe("/sharing/share-offsite/");
    expect(linkedin.searchParams.get("url")).toBe(canonical);
    expect(new URL(linkedin.searchParams.get("url")!).search).toBe("");

    const x = new URL(links.x);
    expect(x.origin).toBe("https://x.com");
    expect(x.pathname).toBe("/intent/tweet");
    expect(x.searchParams.get("text")).toBe(title);
    expect(x.searchParams.get("url")).toBe(canonical);
    expect(new URL(x.searchParams.get("url")!).search).toBe("");
  });
});
