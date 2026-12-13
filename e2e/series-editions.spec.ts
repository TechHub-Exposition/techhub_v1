import postgres from "postgres";
import { expect, test } from "./fixtures";
import { connectLocalDb, createLocalUser, localSupabaseEnabled, localSupabaseSkipReason, signInLocal } from "./local-supabase";

/**
 * FR-SER-1, FR-SER-3, FR-SER-4: a series page owner adds a past-edition story; on an unverified
 * page it waits for review, and once approved it shows on /p/[handle] under "The story so far".
 * LOCAL SUPABASE ONLY, see local-supabase.ts.
 */
test.describe("event series stories", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  test.beforeAll(() => {
    sql = connectLocalDb();
  });
  test.afterAll(async () => {
    await sql?.end();
  });

  test("an owner adds, edits and deletes a past edition; approved entries show on the series page", async (
    { page, context },
    testInfo,
  ) => {
    testInfo.setTimeout(60000);
    const user = await createLocalUser(sql, { prefix: "series" });
    const handle = `e2eseries${Date.now().toString(36)}`;
    try {
      await sql`
        insert into public.pages (handle, name, type, description, status, created_by, approved_at, links)
        values (${handle}, 'E2E Series', 'event_series', 'A yearly test series.', 'approved', ${user.id}, now(),
                ${sql.json({ website: "https://example.com" })})`;
      await signInLocal(context, testInfo, user);

      await page.goto(`/me/pages/${handle}/editions`);
      await page.getByRole("button", { name: "Add a past edition" }).click();
      await page.getByLabel("Year").fill("2025");
      await page.getByLabel("Title").fill("E2E Series 2025");
      await page.getByLabel("Story").fill("Forty teams built for 36 hours.");
      await page.getByRole("button", { name: "Add a number" }).click();
      await page.getByLabel("Label, e.g. Teams").fill("Teams");
      await page.getByLabel("Value, e.g. 120").fill("40");
      await page.getByLabel("Recap link (optional)").fill("https://example.com/recap");
      await page.getByRole("button", { name: "Save edition" }).click();
      await expect(page.getByText("It will show on your page once an admin approves it.")).toBeVisible({ timeout: 10000 });
      await expect(page.getByText("Pending review", { exact: true })).toBeVisible();

      const [row] = await sql<{ id: string; status: string; stats: unknown }[]>`
        select e.id, e.status, e.stats from public.series_editions e join public.pages p on p.id = e.page_id
        where p.handle = ${handle}`;
      expect(row.status).toBe("pending");
      expect(row.stats).toEqual([{ label: "Teams", value: "40" }]);

      // Anon: pending stories stay hidden.
      await page.context().clearCookies();
      await page.goto(`/p/${handle}`);
      await expect(page.getByRole("heading", { name: "The story so far" })).toBeVisible();
      await expect(page.getByText("E2E Series 2025")).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Visit example.com" })).toBeVisible();

      // An admin approves it (as review_series_edition would); the owner then edits the story text.
      await sql.begin(async (tx) => {
        await tx`select set_config('techhub.series_review', 'on', true)`;
        await tx`update public.series_editions set status = 'approved' where id = ${row.id}`;
      });
      await signInLocal(context, testInfo, user);
      await page.goto(`/me/pages/${handle}/editions`);
      await expect(page.getByText("Live", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      await page.getByLabel("Story").fill("Forty teams built for 36 hours at the finals.");
      await page.getByRole("button", { name: "Save edition" }).click();
      // Unverified page: a text edit keeps the approved state (FR-SER-4 re-reviews links and covers only).
      await expect(page.getByText("Saved.", { exact: true })).toBeVisible({ timeout: 10000 });

      await page.context().clearCookies();
      await page.goto(`/p/${handle}`);
      await expect(page.getByText("E2E Series 2025")).toBeVisible();
      await expect(page.getByText("Forty teams built for 36 hours at the finals.")).toBeVisible();
      await expect(page.getByRole("link", { name: "Recap" })).toHaveAttribute("href", "https://example.com/recap");

      await signInLocal(context, testInfo, user);
      await page.goto(`/me/pages/${handle}/editions`);
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      await page.getByRole("button", { name: "Confirm delete" }).click();
      await expect(page.getByText("Deleted.")).toBeVisible({ timeout: 10000 });
      const [{ count }] = await sql<{ count: number }[]>`
        select count(*)::int as count from public.series_editions where id = ${row.id}`;
      expect(count).toBe(0);
    } finally {
      const cleanup = connectLocalDb();
      await cleanup`delete from public.pages where handle = ${handle}`;
      await cleanup`delete from auth.users where id = ${user.id}`;
      await cleanup.end();
    }
  });
});
