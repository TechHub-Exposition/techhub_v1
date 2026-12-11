import { describe, expect, it } from "vitest";
import { formatCardDetails } from "./format";

describe("event card details", () => {
  it("distinguishes an unspecified price from free and paid events", () => {
    const event = { mode: "online" as const, city: null };
    expect(formatCardDetails({ ...event, priceLkr: null }).price).toBe("Price not specified");
    expect(formatCardDetails({ ...event, priceLkr: 0 }).price).toBe("Free");
    expect(formatCardDetails({ ...event, priceLkr: 1500 }).price).toBe("LKR 1,500");
  });

  it("shows the event format and the city when relevant", () => {
    expect(formatCardDetails({ mode: "hybrid", city: "Colombo", priceLkr: 0 }).location).toBe("Hybrid · Colombo");
    expect(formatCardDetails({ mode: "in_person", city: "Kandy", priceLkr: 0 }).location).toBe("In person · Kandy");
    expect(formatCardDetails({ mode: "online", city: null, priceLkr: 0 }).location).toBe("Online");
  });
});
