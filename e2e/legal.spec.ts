import { messages } from "../src/lib/messages/en";
import { expect, test } from "./fixtures";

/**
 * FR-LEGAL-1, FR-LEGAL-2: the privacy, terms, guidelines and contact pages exist and are linked
 * from the footer.
 */
test.describe("legal pages", () => {
  for (const [path, heading] of [
    ["/privacy", messages.legal.privacyTitle],
    ["/terms", messages.legal.termsTitle],
    ["/guidelines", messages.legal.guidelinesTitle],
    ["/contact", messages.legal.contactTitle],
  ] as const) {
    test(`${path} returns 200 and renders its heading`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    });
  }

  test("the footer links to all four pages from the home page", async ({ page }) => {
    await page.goto("/");
    const footer = page.locator("footer");
    await expect(footer.getByRole("link", { name: messages.legal.footerPrivacy })).toHaveAttribute("href", "/privacy");
    await expect(footer.getByRole("link", { name: messages.legal.footerTerms })).toHaveAttribute("href", "/terms");
    await expect(footer.getByRole("link", { name: messages.legal.footerGuidelines })).toHaveAttribute(
      "href",
      "/guidelines",
    );
    await expect(footer.getByRole("link", { name: messages.legal.footerContact })).toHaveAttribute("href", "/contact");
  });

  test("the contact page links a mailto address", async ({ page }) => {
    await page.goto("/contact");
    await expect(page.getByRole("link", { name: messages.legal.contactEmail })).toHaveAttribute(
      "href",
      `mailto:${messages.legal.contactEmail}`,
    );
  });
});
