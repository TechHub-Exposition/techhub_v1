import { describe, expect, it } from "vitest";
import { eventDescriptionPreview } from "./description-preview";

describe("eventDescriptionPreview", () => {
  it("leaves descriptions of 500 words or fewer expanded", () => {
    expect(eventDescriptionPreview(null)).toBeNull();
    expect(eventDescriptionPreview(Array(500).fill("word").join(" "))).toBeNull();
  });

  it("limits longer descriptions while preserving markdown line breaks", () => {
    const description = `Introduction\n\n- First item\n- ${Array(498).fill("word").join(" ")} extra`;
    const preview = eventDescriptionPreview(description);
    expect(preview).toContain("Introduction\n\n- First item\n-");
    expect(preview?.endsWith("…")).toBe(true);
    expect(preview).not.toContain("extra");
  });
});
