import { messages } from "../src/lib/messages/en";
import { expect, test } from "./fixtures";

const m = messages.submitGuide;

/** FR-LEGAL-5: the footer's "Submit an event" button opens a public guide to the submission steps. */
test.describe("How to submit guide", () => {
  test("the footer button opens the guide", async ({ page }) => {
    await page.goto("/");
    const cta = page.locator("footer").getByRole("link", { name: messages.footer.ctaSubmit });
    await expect(cta).toHaveAttribute("href", "/how-to-submit");
    await cta.click();
    await expect(page).toHaveURL(/\/how-to-submit$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(m.title);
  });

  test("lists every step and links into the organizer flow", async ({ page }) => {
    const response = await page.goto("/how-to-submit");
    expect(response?.status()).toBe(200);
    for (const step of m.steps) {
      await expect(page.getByRole("heading", { level: 2, name: step.title })).toBeVisible();
    }
    // Logged out, LoginRequiredLink points at /login?next=<target> once the session check finishes.
    await expect(page.getByRole("main").getByRole("link", { name: m.start })).toHaveAttribute("href", /^\/me\/organiser$|next=%2Fme%2Forganiser$/);
    await expect(page.getByRole("main").getByRole("link", { name: m.submitNow })).toHaveAttribute("href", /^\/submit$|next=%2Fsubmit$/);
  });
});
