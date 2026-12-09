import { expect, test } from "./fixtures";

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
  // The home feed's keyword box submits to /search, where the full filter form lives.
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("searchbox", { name: "Search events" }).fill("");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/\/search\?q=$/, { timeout: 20_000 });
  await page.waitForLoadState("load");
  await expect(page.getByLabel("Subtype")).toBeHidden();
  // Retry until EventSearchForm is hydrated and its onChange reveals Subtype.
  await expect(async () => {
    await page.getByLabel("Event type").selectOption("hackathons");
    await expect(page.getByLabel("Subtype")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  await page.getByLabel("Subtype").selectOption("ctf");
  await page.getByLabel("Event type").selectOption("workshops");
  await expect(page.getByLabel("Subtype")).toHaveValue("");
  await page.getByLabel("Subtype").selectOption("hands-on");
  await page.getByLabel("Host institution").selectOption("sliit");
  await page.getByLabel("Keywords").fill("LLM");
  await page.getByLabel("Event date (Sri Lanka time)").selectOption("custom");
  await page.getByLabel("From date").fill("2026-01-01");
  await page.getByLabel("Through date").fill("2027-12-31");
  await page.getByRole("button", { name: "Search events" }).click();
  await expect(page).toHaveURL(/subtype=hands-on/, { timeout: 20_000 });
  await expect(page.getByLabel("From date")).toHaveValue("2026-01-01");
  const firstResult = page.getByRole("region", { name: "Results" }).getByRole("link").first();
  const empty = page.getByText("No events match.", { exact: false });
  await expect(firstResult.or(empty)).toBeVisible();
  const fresh = await request.get(page.url());
  expect(fresh.ok()).toBe(true);
  expect(await fresh.text()).toContain((await firstResult.count()) > 0
    ? `href="${await firstResult.getAttribute("href")}"`
    : "No events match");

  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/search$/, { timeout: 20_000 });
  await expect(page.getByLabel("Keywords")).toHaveValue("");
});
