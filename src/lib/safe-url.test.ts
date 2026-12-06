import { describe, expect, it } from "vitest";
import { buildMapUrl, getHostname, isSafeHttpsUrl } from "./safe-url";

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
