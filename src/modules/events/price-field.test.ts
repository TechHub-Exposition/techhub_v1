import { describe, expect, it } from "vitest";
import { priceInLkr, pricingFromLkr } from "./price-field";

describe("event pricing", () => {
  it.each([0, null, 2500])("preserves %s on an unrelated edit", price => {
    expect(priceInLkr(pricingFromLkr(price))).toBe(price);
  });
  it("ignores the previous amount when the organiser switches modes", () => {
    expect(priceInLkr({ mode: "free", amount: "500" })).toBe(0);
    expect(priceInLkr({ mode: "unknown", amount: "500" })).toBeNull();
  });
  it.each(["", "0", "-1", "1.5", "abc"])("never treats an invalid paid amount as free (%s)", amount => {
    expect(priceInLkr({ mode: "paid", amount })).toBeUndefined();
  });
});
