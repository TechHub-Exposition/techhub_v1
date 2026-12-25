import { describe, expect, it } from "vitest";
import { buildMapUrl, endedEventWebsite, getHostname, isSafeHttpsUrl } from "./safe-url";

describe("safe-url (SEC-8, FR-EVT-2)", () => {
  it("accepts only https:// URLs", () => {
    expect(isSafeHttpsUrl("https://eventbrite.com/e/123")).toBe(true);
    expect(isSafeHttpsUrl("http://eventbrite.com/e/123")).toBe(false);
    expect(isSafeHttpsUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpsUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeHttpsUrl(null)).toBe(false);
  });

  it("extracts hostname without www.", () => {
    expect(getHostname("https://www.eventbrite.com/e/hackx")).toBe("eventbrite.com");
    expect(getHostname("https://lu.ma/colombo-ai")).toBe("lu.ma");
  });

  it("builds a Google Maps search link for venues", () => {
    const url = buildMapUrl("BMICH", "Bauddhaloka Mawatha", "colombo");
    expect(url).toContain("https://www.google.com/maps/search/?api=1&query=");
    expect(url).toContain("BMICH");
    expect(buildMapUrl(null, null, null)).toBeNull();
  });
});

describe("endedEventWebsite (FR-EVT-7)", () => {
  it("keeps event sites and turns their register page into the home page", () => {
    expect(endedEventWebsite("https://hackx.lk")).toBe("https://hackx.lk/");
    expect(endedEventWebsite("https://events.example.com/2026/recap?lang=en")).toBe("https://events.example.com/2026/recap?lang=en");
    expect(endedEventWebsite("https://genesiz26.vercel.app/register.html")).toBe("https://genesiz26.vercel.app/");
    expect(endedEventWebsite("https://example.com/sign-up/")).toBe("https://example.com/");
  });

  it("drops plain sign-up forms and unsafe links", () => {
    for (const url of ["https://forms.gle/abc", "https://docs.google.com/forms/d/e/x/viewform", "https://acme.typeform.com/to/x", "http://hackx.lk", "", null]) {
      expect(endedEventWebsite(url)).toBeNull();
    }
    expect(endedEventWebsite("https://docs.google.com/document/d/x")).not.toBeNull();
  });
});
