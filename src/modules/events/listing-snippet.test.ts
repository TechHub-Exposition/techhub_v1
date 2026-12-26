import { describe, expect, it } from "vitest";
import { listingSnippets } from "./listing-snippet";

const codes = (...args: Parameters<typeof listingSnippets>) =>
  Object.fromEntries(listingSnippets(...args).map(({ id, code }) => [id, code]));

describe("listingSnippets (FR-SEO-13)", () => {
  it("links an event and a page to their production URL in every format", () => {
    const event = codes("event", "ctf-2026");
    expect(event.html).toContain('<a href="https://techhub.exposition.lk/e/ctf-2026"');
    expect(event.html).toContain(">Listed on Techhub</a>");
    expect(event.markdown).toBe("[Listed on Techhub](https://techhub.exposition.lk/e/ctf-2026)");
    expect(event.text).toBe("Find this event on Techhub: https://techhub.exposition.lk/e/ctf-2026");
    expect(codes("page", "acm").text).toBe("Find our events on Techhub: https://techhub.exposition.lk/p/acm");
  });

  it("cannot break out of the link", () => {
    const { html, markdown } = codes("event", '"><script>alert(1)</script>');
    expect(html).not.toContain("<script>");
    expect(html.match(/"/g)).toHaveLength(4);
    expect(markdown).not.toContain("<script>");
  });
});
