import postgres from "postgres";
import { expect, test } from "./fixtures";
import { connectLocalDb, createLocalUser, localSupabaseEnabled, localSupabaseSkipReason, signInLocal } from "./local-supabase";

/** FR-NOTIF-7, -9 (#205): /me/notifications. LOCAL SUPABASE ONLY, see local-supabase.ts. */
test.describe("notifications page", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  test.beforeAll(() => {
    sql = connectLocalDb();
  });
  test.afterAll(async () => {
    await sql?.end();
  });

  test("logged out, /me/notifications sends the visitor to login", async ({ page }) => {
    await page.goto("/me/notifications");
    await expect(page).toHaveURL(/\/login\?next=\/me\/notifications/);
  });

  test("a signed-in user sees their notifications, marks them read, deletes one, and clears the rest", async ({
    page,
    context,
  }, testInfo) => {
    const user = await createLocalUser(sql, { prefix: "notifpage" });
    try {
      await sql`
        insert into public.notifications (user_id, kind, params, link, created_at) values
          (${user.id}, 'event.approved', ${sql.json({ name: "Colombo Devs Meetup" })}, '/e/colombo-devs', now()),
          (${user.id}, 'event.rejected', ${sql.json({ name: "Bad Event", reason: "Missing a venue." })}, '/me/submissions', now())`;

      await signInLocal(context, testInfo, user);
      await page.goto("/me/notifications");

      await expect(page.getByText('Your event "Colombo Devs Meetup" is live on Techhub.')).toBeVisible();
      await expect(page.getByText('Your event "Bad Event" was not approved.')).toBeVisible();
      await expect(page.getByText("Missing a venue.")).toBeVisible();

      // Opening the page marked both rows read: refreshing shows no unread dots or "New" group,
      // and with nothing left unread, "Mark all as read" has nothing to do, so it doesn't show.
      await page.reload();
      await expect(page.getByTestId("unread-dot")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Mark all as read" })).toHaveCount(0);

      const rows = page.getByTestId("notification-row");
      await expect(rows).toHaveCount(2);
      await rows.first().getByRole("button", { name: "Delete" }).click();
      await expect(rows).toHaveCount(1);

      await page.getByRole("button", { name: "Clear all" }).click();
      await page.getByRole("button", { name: "Yes, clear all" }).click();
      await expect(page.getByText("You're all caught up.")).toBeVisible();

      const [{ count }] = await sql<{ count: string }[]>`
        select count(*)::int as count from public.notifications where user_id = ${user.id}`;
      expect(Number(count)).toBe(0);
    } finally {
      const cleanup = connectLocalDb();
      await cleanup`delete from public.notifications where user_id = ${user.id}`;
      await cleanup`delete from auth.users where id = ${user.id}`;
      await cleanup.end();
    }
  });

  test("filter pills scope the list server-side", async ({ page, context }, testInfo) => {
    const user = await createLocalUser(sql, { prefix: "notiffilter" });
    try {
      await sql`
        insert into public.notifications (user_id, kind, params, link) values
          (${user.id}, 'event.approved', ${sql.json({ name: "Filter Event" })}, '/e/filter-event'),
          (${user.id}, 'page.approved', ${sql.json({ name: "Filter Page" })}, '/p/filter-page')`;

      await signInLocal(context, testInfo, user);
      await page.goto("/me/notifications");
      await expect(page.getByTestId("notification-row")).toHaveCount(2);

      const main = page.locator("#main-content");
      await main.getByRole("link", { name: "Events", exact: true }).click();
      await expect(page).toHaveURL(/filter=events/);
      await expect(page.getByTestId("notification-row")).toHaveCount(1);
      await expect(page.getByText('"Filter Event" is live')).toBeVisible();

      await main.getByRole("link", { name: "Pages", exact: true }).click();
      await expect(page).toHaveURL(/filter=pages/);
      await expect(page.getByTestId("notification-row")).toHaveCount(1);
      await expect(page.getByText('"Filter Page" is live')).toBeVisible();
    } finally {
      const cleanup = connectLocalDb();
      await cleanup`delete from public.notifications where user_id = ${user.id}`;
      await cleanup`delete from auth.users where id = ${user.id}`;
      await cleanup.end();
    }
  });

  test("an unknown kind falls back to the generic line, not an error", async ({ page, context }, testInfo) => {
    const user = await createLocalUser(sql, { prefix: "notifgeneric" });
    try {
      // "unknown.kind" would be refused by the real CHECK constraint on insert; a row this old
      // code can't produce yet is simulated by writing one of the real, not-yet-rendered kinds
      // (comment.reply, added by #206) straight into the table.
      await sql`
        insert into public.notifications (user_id, kind, params) values
          (${user.id}, 'comment.reply', '{}'::jsonb)`;

      await signInLocal(context, testInfo, user);
      await page.goto("/me/notifications");
      await expect(page.getByText("Something happened with one of your submissions.")).toBeVisible();
    } finally {
      const cleanup = connectLocalDb();
      await cleanup`delete from public.notifications where user_id = ${user.id}`;
      await cleanup`delete from auth.users where id = ${user.id}`;
      await cleanup.end();
    }
  });
});
