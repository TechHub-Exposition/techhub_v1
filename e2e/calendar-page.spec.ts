import { messages } from "../src/lib/messages/en";
import { expect, test } from "./fixtures";

test("calendar shows the month and a day panel; far months 404", async ({ page }) => {
  const response = await page.goto("/calendar");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(messages.calendar.heading);
  await expect(page.locator("#cal-day-heading")).toBeVisible();
  await expect(page.getByRole("link", { name: messages.calendar.next })).toHaveAttribute("href", /^\/calendar\/\d{4}-\d{2}$/);

  const far = await page.goto("/calendar/2099-01");
  expect(far?.status()).toBe(404);
});
