import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SafeMarkdown } from "./safe-markdown";

describe("SafeMarkdown (SEC-8)", () => {
  it("strips script tags, event handlers, and javascript: links", () => {
    const xssMarkdown = [
      "# Hello",
      "<script>alert('xss')</script>",
      '<img src="x" onerror="alert(1)" />',
      "[Click me](javascript:alert(1))",
      "[Safe link](https://exposition.lk)",
    ].join("\n\n");

    const html = renderToStaticMarkup(SafeMarkdown({ content: xssMarkdown }));
    expect(html).not.toContain("<script");
    expect(html).not.toContain("onerror");
    expect(html).not.toContain("javascript:");
    expect(html).toContain('href="https://exposition.lk"');
    expect(html).toContain('rel="noopener noreferrer nofollow ugc"');
  });
});
