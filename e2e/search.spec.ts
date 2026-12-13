import { expect, test } from "./fixtures";
import { messages } from "../src/lib/messages/en";

test("public search renders a shareable filter and links to the institution page", async ({ request }) => {
  test.setTimeout(90_000);
  const filtered = await request.get("/search?institution=sliit");
  expect(filtered.ok()).toBe(true);
  const html = await filtered.text();
  expect(html).toContain('<meta name="robots" content="noindex, follow"');
  expect(html).toContain('href="/i/sliit"');
  expect(html).toContain('value="sliit" selected=""');

  const institution = await request.get("/i/sliit");
  expect(institution.ok()).toBe(true);
  const landing = await institution.text();
  expect(landing).toMatch(/<h1[^>]*>[^<]*Sri Lanka Institute of Information Technology[^<]*<\/h1>/i);
  expect(landing).toMatch(/<header class="flex flex-col gap-3">[\s\S]*?<p[^>]*>[^<]+/);
  expect(landing).toContain("Upcoming events");
  expect(landing).toContain("Recent past events");
});

test("users can combine filters, revisit a copied URL, and reset their search", async ({ page, request }) => {
  test.setTimeout(90_000);
  // The redesigned feed shows a filter sidebar on the desktop viewport.
  await page.goto("/search", { waitUntil: "domcontentloaded" });
  await page.getByRole("searchbox", { name: "Search events" }).fill("");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/\/search\?q=#upcoming$/, { timeout: 20_000 });
  await page.waitForLoadState("load");
  await page.getByRole("searchbox", { name: "Search events" }).fill("LLM");
  const filters = page.getByRole("complementary", { name: messages.home.allFiltersTitle });
  await filters.locator("summary").click();
  await expect(filters.getByLabel("Subtype")).toBeHidden();
  // Retry until EventSearchForm is hydrated and its onChange reveals Subtype.
  await expect(async () => {
    await filters.getByLabel("Event type").selectOption("hackathons");
    await expect(filters.getByLabel("Subtype")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  await filters.getByLabel("Subtype").selectOption("ctf");
  await filters.getByLabel("Event type").selectOption("workshops");
  await expect(filters.getByLabel("Subtype")).toHaveValue("");
  await filters.getByLabel("Subtype").selectOption("hands-on");
  await filters.getByLabel("Host institution").selectOption("sliit");
  await filters.getByLabel("Custom range").check();
  await filters.getByLabel("From date").fill("2026-01-01");
  await filters.getByLabel("Through date").fill("2027-12-31");
  await filters.getByRole("button", { name: messages.home.applyFilters }).click();
  await expect(page).toHaveURL(/subtype=hands-on/, { timeout: 20_000 });
  await expect(page).toHaveURL(/q=LLM/);
  const firstResult = page.getByRole("region", { name: "Results" }).getByRole("link").first();
  const empty = page.getByText(messages.eventEmpty.noResults, { exact: true });
  await expect(firstResult.or(empty)).toBeVisible();
  const fresh = await request.get(page.url());
  expect(fresh.ok()).toBe(true);
  expect(await fresh.text()).toContain((await firstResult.count()) > 0
    ? `href="${await firstResult.getAttribute("href")}"`
    : messages.eventEmpty.noResults);

  await expect(filters.getByLabel("From date")).toHaveValue("2026-01-01");
  await filters.getByRole("link", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/search#upcoming$/, { timeout: 20_000 });
  await expect(page.getByRole("searchbox", { name: "Search events" })).toHaveValue("");
});
