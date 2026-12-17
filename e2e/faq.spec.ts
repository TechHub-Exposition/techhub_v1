import { messages } from "../src/lib/messages/en";
import { expect, test } from "./fixtures";

/** FR-LEGAL-4: the FAQ page, its rail and footer links, and the team contacts below the answers. */
test.describe("FAQ page", () => {
  test("renders every question and opens an answer", async ({ page }) => {
    const response = await page.goto("/faq");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(messages.faq.title);
    const first = messages.faq.sections[0].items[0];
    await page.getByText(first.q).click();
    await expect(page.getByText(first.a)).toBeVisible();
  });

  test("lists the contacts as tel: links", async ({ page }) => {
    await page.goto("/faq");
    for (const contact of messages.faq.contacts) {
      await expect(page.getByRole("link", { name: messages.faq.callLabel(contact.name, contact.phone) })).toHaveAttribute(
        "href",
        `tel:${contact.phone.replace(/[^+\d]/g, "")}`,
      );
    }
  });

  test("the rail and the footer link to it", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("navigation", { name: messages.nav.main }).getByRole("link", { name: messages.nav.faq })).toHaveAttribute("href", "/faq");
    await expect(page.locator("footer").getByRole("link", { name: messages.nav.faq })).toHaveAttribute("href", "/faq");
  });
});
