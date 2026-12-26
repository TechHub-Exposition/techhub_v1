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

test("year heatmap selects days across months and supports arrow keys", async ({ page }) => {
  const year = new Date().getUTCFullYear();
  await page.goto(`/calendar/${year}-02`);
  const graph = page.locator(".cal-year");
  await expect(graph.locator("a.cal-square")).toHaveCount(new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1 ? 366 : 365);
  await graph.locator(`a[href$="#day-${year}-03-10"]`).click();
  await expect(page.locator("#cal-day-heading")).toContainText("March 10");
  // The heading can already read "March 10" in the server HTML when that is the month's first day
  // with events, so the grid may not be hydrated yet: retry until the arrow key moves focus.
  await expect(async () => {
    await graph.locator("a[data-selected]").focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(":focus")).toHaveAttribute("href", new RegExp(`#day-${year}-03-17$`), { timeout: 1000 });
  }).toPass();
  await page.keyboard.press("Enter");
  await expect(page.locator("#cal-day-heading")).toContainText("March 17");
});
