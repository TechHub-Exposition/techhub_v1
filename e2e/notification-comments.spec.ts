import postgres from "postgres";
import { expect, test } from "./fixtures";
import { connectLocalDb, createLocalUser, localSupabaseEnabled, localSupabaseSkipReason, signInLocal } from "./local-supabase";

/** FR-NOTIF-5 (#206): comment replies and comments on your event, end to end through the UI. */
test.describe("comment notifications", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  test.beforeAll(() => {
    sql = connectLocalDb();
  });
  test.afterAll(async () => {
    await sql?.end();
  });

  test("a top-level comment notifies the submitter, and a reply notifies the comment's author", async ({
    page,
    context,
  }, testInfo) => {
    const submitter = await createLocalUser(sql, { prefix: "notifcmt-sub" });
    const commenter = await createLocalUser(sql, { prefix: "notifcmt-one" });
    const [event] = await sql<{ id: string; slug: string }[]>`
      insert into public.events (type, topics, title, summary, starts_at, ends_at, mode,
        registration_mode, status, submitted_by, created_by, approved_at)
      values ('meetups', '{web}', 'Notif Comment Event', 'A summary of this test event.',
        now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'approved',
        ${submitter.id}, ${submitter.id}, now())
      returning id, slug`;

    try {
      await signInLocal(context, testInfo, commenter);
      await page.goto(`/e/${event.slug}`);
      await page.getByPlaceholder("Add a comment…").fill("First comment on this event.");
      await page.getByRole("button", { name: "Post", exact: true }).click();
      await expect(page.getByText("First comment on this event.")).toBeVisible();

      await context.clearCookies();
      await signInLocal(context, testInfo, submitter);
      await page.goto("/me/notifications");
      await expect(page.getByTestId("notification-row")).toHaveCount(1);

      await page.goto(`/e/${event.slug}`);
      await page.getByRole("button", { name: "Reply" }).click();
      const replyComposer = page.getByTestId("reply-composer");
      await replyComposer.getByPlaceholder("Write a reply…").fill("A reply from the submitter.");
      await replyComposer.getByRole("button", { name: "Post", exact: true }).click();
      await expect(replyComposer).toHaveCount(0);

      await context.clearCookies();
      await signInLocal(context, testInfo, commenter);
      await page.goto("/me/notifications");
      await expect(page.getByTestId("notification-row")).toHaveCount(1);
      await expect(page.getByText("replied to your comment.")).toBeVisible();
    } finally {
      const cleanup = connectLocalDb();
      await cleanup`delete from public.events where id = ${event.id}`;
      await cleanup`delete from auth.users where id in (${submitter.id}, ${commenter.id})`;
      await cleanup.end();
    }
  });
});
