import postgres from "postgres";
import { expect, test } from "./fixtures";
import { connectLocalDb, createLocalUser, localSupabaseEnabled, localSupabaseSkipReason, signInLocal } from "./local-supabase";

/**
 * FR-SER-4: a pending past-edition story shows in the admin queue with its series name; approving
 * it publishes it, rejecting needs a reason. LOCAL SUPABASE ONLY, see local-supabase.ts.
 */
test.describe("admin review of series stories", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  test.beforeAll(() => {
    sql = connectLocalDb();
  });
  test.afterAll(async () => {
    await sql?.end();
  });

  test("an admin approves one story and rejects another with a reason", async ({ page, context }, testInfo) => {
    testInfo.setTimeout(60000);
    const owner = await createLocalUser(sql, { prefix: "series-owner" });
    const admin = await createLocalUser(sql, { prefix: "series-admin" });
    const handle = `e2eqseries${Date.now().toString(36)}`;
    try {
      await sql`insert into public.user_roles (user_id, role) values (${admin.id}, 'admin')`;
      const [{ id: pageId }] = await sql<{ id: string }[]>`
        insert into public.pages (handle, name, type, description, status, created_by, approved_at)
        values (${handle}, 'Queue Series', 'event_series', 'A series for the queue test.', 'approved', ${owner.id}, now())
        returning id`;
      // Inserted as postgres on an unverified page, so the trigger makes both pending.
      await sql`insert into public.series_editions (page_id, year, title, story) values
        (${pageId}, 2025, 'Queue Series 2025', 'Approve me.'),
        (${pageId}, 2024, 'Queue Series 2024', 'Reject me.')`;

      await signInLocal(context, testInfo, admin);
      await page.goto("/admin/stories");
      const approveCard = page.getByTestId("admin-series-story").filter({ hasText: "Queue Series 2025" });
      await expect(approveCard).toContainText("Queue Series");
      await approveCard.getByRole("button", { name: "Approve" }).click();
      await expect(approveCard).toHaveCount(0, { timeout: 10000 });

      const rejectCard = page.getByTestId("admin-series-story").filter({ hasText: "Queue Series 2024" });
      await rejectCard.getByRole("button", { name: "Reject" }).click();
      await expect(rejectCard.getByText("A reason is required to reject.")).toBeVisible();
      await rejectCard.getByLabel("Reason").fill("Needs a real story.");
      await rejectCard.getByRole("button", { name: "Reject" }).click();
      await expect(rejectCard).toHaveCount(0, { timeout: 10000 });

      const rows = await sql<{ year: number; status: string }[]>`
        select year, status from public.series_editions where page_id = ${pageId} order by year`;
      expect(rows).toEqual([
        { year: 2024, status: "rejected" },
        { year: 2025, status: "approved" },
      ]);
      const [{ count }] = await sql<{ count: number }[]>`
        select count(*)::int as count from public.audit_log
        where target_table = 'series_editions' and reason = 'Needs a real story.'`;
      expect(count).toBe(1);

      await page.context().clearCookies();
      await page.goto(`/p/${handle}`);
      await expect(page.getByText("Queue Series 2025")).toBeVisible();
      await expect(page.getByText("Queue Series 2024")).toHaveCount(0);
    } finally {
      const cleanup = connectLocalDb();
      await cleanup`delete from public.pages where handle = ${handle}`;
      await cleanup`delete from auth.users where id in (${owner.id}, ${admin.id})`;
      await cleanup.end();
    }
  });
});
