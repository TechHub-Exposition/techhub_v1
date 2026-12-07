import { describe, expect, it } from "vitest";
import {
  buildBreadcrumbJsonLd,
  buildEventJsonLd,
  buildOrganizationJsonLd,
  serializeJsonLd,
  toSltIso,
} from "./json-ld";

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
    expect(ld.previousStartDate).toBe("2026-12-03T09:30:00+05:30");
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

  it("emits EventMovedOnline when mode is online and previousMode is set (FR-SEO-11)", () => {
    const fromInPerson = buildEventJsonLd({
      ...baseEvent,
      mode: "online",
      previousMode: "in_person",
    });
    expect(fromInPerson.eventStatus).toBe("https://schema.org/EventMovedOnline");

    const fromHybrid = buildEventJsonLd({
      ...baseEvent,
      mode: "online",
      previousMode: "hybrid",
    });
    expect(fromHybrid.eventStatus).toBe("https://schema.org/EventMovedOnline");
  });

  it("does not emit EventMovedOnline when previousMode is null or mode is not online", () => {
    const onlineNoPrev = buildEventJsonLd({
      ...baseEvent,
      mode: "online",
      previousMode: null,
    });
    expect(onlineNoPrev.eventStatus).toBe("https://schema.org/EventScheduled");

    const movedBackInPerson = buildEventJsonLd({
      ...baseEvent,
      mode: "in_person",
      previousMode: "in_person",
    });
    expect(movedBackInPerson.eventStatus).toBe("https://schema.org/EventScheduled");

    const hybridWithPrev = buildEventJsonLd({
      ...baseEvent,
      mode: "hybrid",
      previousMode: "in_person",
    });
    expect(hybridWithPrev.eventStatus).toBe("https://schema.org/EventScheduled");
  });

  it("enforces Cancelled > EventMovedOnline > EventRescheduled precedence", () => {
    const cancelledAndMoved = buildEventJsonLd({
      ...baseEvent,
      mode: "online",
      previousMode: "in_person",
      cancelledAt: "2026-12-05T00:00:00Z",
      previousStartsAt: "2026-12-03T04:00:00Z",
    });
    expect(cancelledAndMoved.eventStatus).toBe("https://schema.org/EventCancelled");
    expect(cancelledAndMoved.previousStartDate).toBeUndefined();

    const movedAndRescheduled = buildEventJsonLd({
      ...baseEvent,
      mode: "online",
      previousMode: "in_person",
      previousStartsAt: "2026-12-03T04:00:00Z",
    });
    expect(movedAndRescheduled.eventStatus).toBe("https://schema.org/EventMovedOnline");
    expect(movedAndRescheduled.previousStartDate).toBeUndefined();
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

  it("emits dates with the +05:30 offset (FR-SEO-4)", () => {
    expect(toSltIso("2026-12-10T04:00:00Z")).toBe("2026-12-10T09:30:00+05:30");
    // Crosses midnight in SLT.
    expect(toSltIso("2026-12-10T20:00:00Z")).toBe("2026-12-11T01:30:00+05:30");
    const ld = buildEventJsonLd(baseEvent);
    expect(ld.startDate).toBe("2026-12-10T09:30:00+05:30");
    expect(ld.endDate).toBe("2026-12-10T17:30:00+05:30");
  });

  it("maps attendance mode to location: Place, VirtualLocation, or both", () => {
    const place = buildEventJsonLd(baseEvent).location as Record<string, unknown>;
    expect(place["@type"]).toBe("Place");
    expect((place.address as Record<string, unknown>).addressCountry).toBe("LK");

    const online = buildEventJsonLd({
      ...baseEvent,
      mode: "online",
      onlineUrl: "https://meet.example.com/abc",
    });
    expect(online.eventAttendanceMode).toBe("https://schema.org/OnlineEventAttendanceMode");
    expect(online.location).toEqual({ "@type": "VirtualLocation", url: "https://meet.example.com/abc" });

    const hybrid = buildEventJsonLd({ ...baseEvent, mode: "hybrid" });
    expect(hybrid.eventAttendanceMode).toBe("https://schema.org/MixedEventAttendanceMode");
    expect((hybrid.location as { "@type": string }[]).map((l) => l["@type"])).toEqual([
      "Place",
      "VirtualLocation",
    ]);
  });

  it("falls back to the registration link, then the event page, for the virtual location", () => {
    const viaRegistration = buildEventJsonLd({ ...baseEvent, mode: "online" }).location as { url: string };
    expect(viaRegistration.url).toBe("https://hackx.lk/register");
    const viaPage = buildEventJsonLd({ ...baseEvent, mode: "online", registrationUrl: null })
      .location as { url: string };
    expect(viaPage.url).toBe("https://techhub.exposition.lk/e/hackx-2026-12-10");
  });

  it("drops non-https URLs from untrusted fields", () => {
    const ld = buildEventJsonLd({
      ...baseEvent,
      mode: "online",
      onlineUrl: "javascript:alert(1)",
      registrationUrl: "http://insecure.example.com",
      performers: [{ name: "Sam", url: "javascript:alert(1)" }],
      sponsors: [{ name: "Acme", url: "http://acme.example.com" }],
    });
    const text = JSON.stringify(ld);
    expect(text).not.toContain("javascript:");
    expect(text).not.toContain("http://insecure");
    expect(text).not.toContain("http://acme");
  });

  it("includes offers, capacity, image, organizer, performers and sponsors", () => {
    const ld = buildEventJsonLd({
      ...baseEvent,
      priceLkr: 1500,
      capacity: 200,
      approvedAt: "2026-12-01T00:00:00Z",
      imageUrl: "https://cdn.example.com/cover.webp",
      hostPageUrl: "https://techhub.exposition.lk/p/imssa",
      performers: [{ name: "Ada Perera", url: "https://ada.example.com" }],
      sponsors: [{ name: "Acme", url: null }],
    });
    expect(ld.offers).toEqual({
      "@type": "Offer",
      price: 1500,
      priceCurrency: "LKR",
      url: "https://hackx.lk/register",
      availability: "https://schema.org/InStock",
      validFrom: "2026-12-01T05:30:00+05:30",
    });
    expect(ld.maximumAttendeeCapacity).toBe(200);
    expect(ld.image).toEqual(["https://cdn.example.com/cover.webp"]);
    expect(ld.organizer).toEqual({
      "@type": "Organization",
      name: "IMSSA",
      url: "https://techhub.exposition.lk/p/imssa",
    });
    expect(ld.performer).toEqual([
      { "@type": "Person", name: "Ada Perera", url: "https://ada.example.com" },
    ]);
    expect(ld.sponsor).toEqual([{ "@type": "Organization", name: "Acme" }]);
  });

  it("treats a missing price as free and a person host as a Person organizer", () => {
    const ld = buildEventJsonLd({ ...baseEvent, priceLkr: null });
    expect((ld.offers as { price: number }).price).toBe(0);
    expect((ld.organizer as { "@type": string })["@type"]).toBe("Person");
  });
});

describe("Organization JSON-LD (FR-SEO-17)", () => {
  it("emits name, url, logo and https sameAs links only", () => {
    const ld = buildOrganizationJsonLd({
      name: "IMSSA",
      url: "https://techhub.exposition.lk/p/imssa",
      logoUrl: "https://cdn.example.com/logo.webp",
      sameAs: ["https://linkedin.com/company/imssa", "http://insecure.example.com", null],
    });
    expect(ld).toEqual({
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "IMSSA",
      url: "https://techhub.exposition.lk/p/imssa",
      logo: "https://cdn.example.com/logo.webp",
      sameAs: ["https://linkedin.com/company/imssa"],
    });
  });

  it("omits empty optional properties", () => {
    const ld = buildOrganizationJsonLd({ name: "X Club", url: "https://techhub.exposition.lk/p/x" });
    expect(ld).not.toHaveProperty("logo");
    expect(ld).not.toHaveProperty("sameAs");
  });
});
