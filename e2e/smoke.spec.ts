import { messages } from "../src/lib/messages/en";
import { expect, test } from "./fixtures";

test("home page renders the tagline and the upcoming events card", async ({ page, baseURL }) => {
  const response = await page.goto("/");

  // Without a valid Access service token the preview redirects to the Access login page, which
  // also answers 200: assert we are still on the app's own origin.
  expect(response?.status()).toBe(200);
  expect(new URL(page.url()).origin).toBe(new URL(baseURL!).origin);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`${messages.home.wordmarkTech}${messages.home.wordmarkHub} ${messages.home.titlePlace}`);
  await expect(page.getByRole("heading", { level: 2, name: messages.home.upcoming })).toBeVisible();
});
