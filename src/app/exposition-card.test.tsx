import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { messages } from "@/lib/messages/en";
import { ExpositionCard } from "./exposition-card";

describe("ExpositionCard", () => {
  it("renders Exposition branding copy and safe external link", () => {
    const html = renderToStaticMarkup(<ExpositionCard />);
    const c = messages.home.expositionCard;

    expect(html).toContain(c.heading);
    expect(html).toContain(c.body);
    expect(html).toContain(c.cta);
    expect(html).toContain(`href="${messages.brand.expositionUrl}"`);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain(`aria-label="${c.ctaLabel}"`);
  });
});
