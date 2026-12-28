import { messages } from "../src/lib/messages/en";
import { expect, test } from "./fixtures";

// FR-EVT-9: the event page leads back to where the visitor was.
test("Back returns to the feed at the same scroll position", async ({ page }) => {
  await page.goto("/");
  const post = page.locator(".social-post").last().locator("a.social-card-media");
  test.skip((await post.count()) === 0, "needs an event in the feed");
  await post.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(0);
  await post.click();
  await expect(page).toHaveURL(/\/e\//);
  await page.getByRole("link", { name: messages.eventDetail.back, exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before - 50);
});

test("Back goes home when the event was opened directly", async ({ page }) => {
  await page.goto("/");
  const href = await page.locator('.social-post a[href^="/e/"]').first().getAttribute("href").catch(() => null);
  test.skip(!href, "needs an event in the feed");
  // A new tab has no earlier page of ours to return to.
  const direct = await page.context().newPage();
  await direct.goto(href!);
  await direct.getByRole("link", { name: messages.eventDetail.back, exact: true }).click();
  await expect(direct).toHaveURL((url) => url.pathname === "/");
});

// FR-DISC-2: the arrow's link covers the dates and title row of a post.
test("Clicking anywhere in a post's title row opens the event", async ({ page }) => {
  await page.goto("/");
  const post = page.locator(".social-post").first();
  test.skip((await post.count()) === 0, "needs an event in the feed");
  const slug = await post.getAttribute("data-event-slug");
  await post.locator(".post-dates").click({ force: true });
  await expect(page).toHaveURL((url) => url.pathname === `/e/${slug}`);
});
