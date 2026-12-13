import { messages } from "../src/lib/messages/en";
import { expect, test } from "./fixtures";

// FR-AUTH-3, NFR-UX-3. Logged out: Submit opens the login sheet instead of navigating, the sheet
// returns to /submit after login, and it works from the keyboard.
test("Submit opens the login sheet when logged out and returns to /submit", async ({ page }) => {
  await page.goto("/");
  // The header appears after the opening hero sequence.
  await page.getByRole("heading", { name: messages.home.upcoming }).scrollIntoViewIfNeeded();
  const submit = page
    .getByRole("navigation", { name: messages.nav.main })
    .getByRole("link", { name: messages.nav.submit, exact: true });
  // Wait for the session check to finish: the header shows "Log in" once it knows.
  await expect(page.getByRole("link", { name: messages.auth.signIn })).toBeVisible();

  await submit.click();
  const sheet = page.getByRole("dialog", { name: messages.auth.sheetTitle });
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect(sheet.locator('input[name="next"]')).toHaveValue("/submit");
  await expect(sheet.getByRole("button", { name: messages.auth.continueWithGoogle })).toBeFocused();
  await expect(sheet.getByRole("button", { name: messages.auth.continueWithLinkedIn })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(submit).toBeFocused();
});

test("Log in opens the sheet and returns to the current page", async ({ page }) => {
  await page.goto("/?from=test");
  await page.getByRole("heading", { name: messages.home.upcoming }).scrollIntoViewIfNeeded();
  await page.getByRole("link", { name: messages.auth.signIn }).click();
  const sheet = page.getByRole("dialog", { name: messages.auth.sheetTitle });
  await expect(sheet.locator('input[name="next"]')).toHaveValue("/?from=test");
});

test("an impossible or unknown handle is a 404 (FR-PRO-1)", async ({ page }) => {
  expect((await page.goto("/u/not-a-handle"))?.status()).toBe(404);
  expect((await page.goto("/u/zz_no_such_user_zz"))?.status()).toBe(404);
});
