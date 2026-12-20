import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { AuthContext } from "@/lib/auth-context";
import { messages } from "@/lib/messages/en";
import { SiteFooter } from "./site-footer";

function renderFooter() {
  return renderToStaticMarkup(
    <AuthContext.Provider value={{ user: undefined, openLoginSheet: () => {}, takeAction: () => null }}>
      <SiteFooter />
    </AuthContext.Provider>,
  );
}

describe("SiteFooter", () => {
  it("renders a footer landmark with Techhub branding and all existing links", () => {
    const html = renderFooter();

    expect(html).toContain('<footer class="site-footer">');
    expect(html).toContain("/images/techhub-wordmark.webp");
    expect(html).toContain(messages.brand.tagline);
    expect(html).toContain(messages.legal.footerCopyright);

    for (const [href, label] of [
      ["/", messages.notFound.home],
      ["/search", messages.nav.search],
      ["/faq", messages.nav.faq],
      ["/privacy", messages.legal.footerPrivacy],
      ["/terms", messages.legal.footerTerms],
      ["/guidelines", messages.legal.footerGuidelines],
      ["/contact", messages.legal.footerContact],
      ["/how-to-submit", messages.footer.ctaSubmit],
    ] as const) {
      expect(html).toContain(`href="${href}"`);
      expect(html).toContain(label);
    }

    expect(html).toContain(`aria-label="${messages.footer.backToTop}"`);
    // FR-ORG-3: the footer sends everyone to the guide, not straight to the form.
    expect(html).not.toContain('href="/submit"');
  });

  it("uses Techhub marquee labels and avoids Exposition assets", () => {
    const text = renderFooter().replaceAll("&amp;", "&");

    for (const item of messages.footer.marqueeItems) {
      expect(text).toContain(item);
    }
    expect(text).not.toContain("handshake");
    expect(text).not.toContain("ExpoLogo");
  });
});
