import postgres from "postgres";
import { expect, test } from "./fixtures";
import { connectLocalDb, createLocalUser, localSupabaseEnabled, localSupabaseSkipReason, signInLocal } from "./local-supabase";

/** FR-NOTIF-6 (#204): the header bell and its unread count. LOCAL SUPABASE ONLY, see local-supabase.ts. */
test.describe("notification bell", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  test.beforeAll(() => {
    sql = connectLocalDb();
  });
  test.afterAll(async () => {
    await sql?.end();
  });

  test("signed-in user with 2 unread sees the count; a focused tab makes no further requests; refocusing after a minute refetches once", async ({
    page,
    context,
  }, testInfo) => {
    const user = await createLocalUser(sql, { prefix: "bell" });
    try {
      await sql`
        insert into public.notifications (user_id, kind, params, link) values
          (${user.id}, 'event.tomorrow', ${sql.json({ title: "Test Event One" })}, '/e/test-one'),
          (${user.id}, 'event.tomorrow', ${sql.json({ title: "Test Event Two" })}, '/e/test-two')`;

      let rpcCalls = 0;
      await page.route("**/rest/v1/rpc/notification_unread_count*", async (route) => {
        rpcCalls++;
        await route.continue();
      });

      await page.clock.install();
      await signInLocal(context, testInfo, user);
      await page.goto("/");

      const bell = page.locator(".notif-bell");
      await expect(bell).toHaveAttribute("aria-label", "Notifications, 2 unread");
      await expect(page.locator(".notif-bell-dot")).toBeVisible();
      const callsAfterLoad = rpcCalls;
      expect(callsAfterLoad).toBeGreaterThanOrEqual(1);

      // A focused tab makes no further requests: toggling hidden/visible well inside the minute
      // throttle must not refetch.
      await page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
        Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await page.waitForTimeout(200);
      expect(rpcCalls).toBe(callsAfterLoad);

      // Refocusing after a minute has passed refetches exactly once.
      await page.clock.fastForward(61_000);
      await page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
        Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await expect.poll(() => rpcCalls).toBe(callsAfterLoad + 1);
    } finally {
      const cleanup = connectLocalDb();
      await cleanup`delete from public.notifications where user_id = ${user.id}`;
      await cleanup`delete from auth.users where id = ${user.id}`;
      await cleanup.end();
    }
  });

  test("a signed-out visitor sees no bell", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".notif-bell")).toHaveCount(0);
  });
});
