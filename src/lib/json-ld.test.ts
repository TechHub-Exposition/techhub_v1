import { describe, expect, it } from "vitest";
import { buildBreadcrumbJsonLd, buildEventJsonLd, serializeJsonLd } from "./json-ld";

describe("json-ld (FR-EVT-6, SEC-8)", () => {
  const baseEvent = {
    slug: "hackx-2026-12-10",
    title: "HackX </script><script>alert(1)</script>",
    summary: "Annual hackathon",
    startsAt: "2026-12-10T04:00:00Z",
    endsAt: "2026-12-10T12:00:00Z",
    mode: "in_person" as const,
    venueName: "UOK",
    address: "Kelaniya",
    city: "kelaniya",
    priceLkr: 0,
    cancelledAt: null,
    registrationUrl: "https://hackx.lk/register",
    hostName: "IMSSA",
    siteUrl: "https://techhub.exposition.lk",
  };

  it("escapes < as \\u003c when serializing", () => {
    const serialized = serializeJsonLd(buildEventJsonLd(baseEvent));
    expect(serialized).not.toContain("</script>");
    expect(serialized).toContain("\\u003c/script>");
  });

  it("sets EventCancelled when cancelledAt is present", () => {
    const ld = buildEventJsonLd({ ...baseEvent, cancelledAt: "2026-12-05T00:00:00Z" });
    expect(ld.eventStatus).toBe("https://schema.org/EventCancelled");
  });

  it("reports EventRescheduled with previousStartDate after a date move (FR-SEO-11)", () => {
    const ld = buildEventJsonLd({ ...baseEvent, previousStartsAt: "2026-12-03T04:00:00Z" });
    expect(ld.eventStatus).toBe("https://schema.org/EventRescheduled");
    expect(ld.previousStartDate).toBe("2026-12-03T04:00:00Z");
  });

  it("cancelled takes precedence over rescheduled and scheduled is the default", () => {
    const both = buildEventJsonLd({
      ...baseEvent,
      cancelledAt: "2026-12-05T00:00:00Z",
      previousStartsAt: "2026-12-03T04:00:00Z",
    });
    expect(both.eventStatus).toBe("https://schema.org/EventCancelled");
    expect(both.previousStartDate).toBeUndefined();
    expect(buildEventJsonLd(baseEvent).eventStatus).toBe("https://schema.org/EventScheduled");
  });

  it("builds BreadcrumbList JSON-LD (FR-SEO-12)", () => {
    const crumbs = buildBreadcrumbJsonLd([
      { name: "Home", url: "https://techhub.exposition.lk/" },
      { name: "Hackathons", url: "https://techhub.exposition.lk/?type=hackathons" },
      { name: "HackX", url: "https://techhub.exposition.lk/e/hackx" },
    ]);
    expect(crumbs["@type"]).toBe("BreadcrumbList");
    expect((crumbs.itemListElement as unknown[]).length).toBe(3);
  });
});
