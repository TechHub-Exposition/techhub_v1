import { expect, test } from "./fixtures";

// FR-PRO-3, FR-PRO-4: /me and onboarding are dynamic and need login; logged out they go to /login
// and keep where the user was headed.
test("logged out, /me and onboarding send the visitor to login", async ({ page }) => {
  await page.goto("/me");
  await expect(page).toHaveURL(/\/login\?next=\/me$/);
  await page.goto("/me/onboarding?next=/submit");
  await expect(page).toHaveURL(/\/login\?next=/);
  await expect(page.locator('input[name="next"]')).toHaveValue("/me/onboarding?next=%2Fsubmit");
});
