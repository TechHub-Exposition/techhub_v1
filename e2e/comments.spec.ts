import type postgres from "postgres";
import { expect, test } from "./fixtures";
import {
  connectLocalDb,
  createLocalUser,
  localSupabaseEnabled,
  localSupabaseSkipReason,
  signInLocal,
  type LocalUser,
} from "./local-supabase";

/**
 * FR-CMT-1..10 (#42): comments on the event detail page, reporting a comment, and the admin
 * moderation queue reusing /admin/reports for both events and comments.
 * LOCAL SUPABASE ONLY: see e2e/local-supabase.ts for how to run it.
 */
test.describe("comments", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  const users: LocalUser[] = [];
  const eventIds: string[] = [];
  test.beforeAll(() => {
    sql = connectLocalDb();
  });
  test.afterAll(async () => {
    if (eventIds.length) await sql`delete from public.events where id in ${sql(eventIds)}`;
    if (users.length) await sql`delete from auth.users where id in ${sql(users.map((u) => u.id))}`;
    await sql?.end();
  });

  async function newUser(prefix: string) {
    const u = await createLocalUser(sql, { prefix });
    users.push(u);
    return u;
  }

  async function newApprovedEvent(title: string, submitterId: string) {
    const [event] = await sql<{ id: string; slug: string }[]>`
      insert into public.events (type, topics, title, summary, starts_at, ends_at, mode,
        registration_mode, status, submitted_by, created_by, approved_at)
      values ('meetups', '{web}', ${title}, 'A summary of this test event.', now() + interval '10 days',
        now() + interval '10 days 2 hours', 'online', 'none', 'approved', ${submitterId}, ${submitterId}, now())
      returning id, slug`;
    eventIds.push(event.id);
    return event;
  }

  test("a logged-in user can post a comment and reply to it", async ({ page, context }) => {
    const submitter = await newUser("cmt-sub");
    const commenter = await newUser("cmt-one");
    const event = await newApprovedEvent("E2E Commentable Event", submitter.id);
    await signInLocal(context, test.info(), commenter);

    await page.goto(`/e/${event.slug}`);
    await page.getByPlaceholder("Add a comment…").fill("Looking forward to this!");
    await page.getByRole("button", { name: "Post", exact: true }).click();
    await expect(page.getByText("Looking forward to this!")).toBeVisible();

    await page.getByRole("button", { name: "Reply" }).click();
    const replyComposer = page.getByTestId("reply-composer");
    await replyComposer.getByPlaceholder("Write a reply…").fill("Me too");
    await replyComposer.getByRole("button", { name: "Post", exact: true }).click();
    // The reply composer only unmounts once postCommentAction has resolved successfully, so
    // waiting for it to disappear (rather than a fixed timeout) avoids a race with the insert.
    await expect(replyComposer).toHaveCount(0);
    await expect(page.getByText("Me too")).toBeVisible();

    const rows = await sql<{ parent_id: string | null }[]>`
      select parent_id from public.comments where event_id = ${event.id} order by created_at`;
    expect(rows).toHaveLength(2);
    expect(rows[0].parent_id).toBeNull();
    expect(rows[1].parent_id).not.toBeNull();
  });

  test("signing in restores a draft without publishing it", async ({ page, context }) => {
    const owner = await newUser("cmt-owner");
    const user = await newUser("cmt-return");
    const event = await newApprovedEvent("E2E Comment Return", owner.id);
    await page.goto(`/e/${event.slug}`);
    const composer = page.getByTestId("composer");
    await composer.locator("textarea").fill("Keep this as a draft");
    await composer.getByRole("button").click();
    await expect(page.getByTestId("login-sheet")).toBeVisible();
    await signInLocal(context, test.info(), user);
    await page.reload();
    await expect(composer.locator("textarea")).toHaveValue("Keep this as a draft");
    expect(await sql`select 1 from public.comments where event_id = ${event.id}`).toHaveLength(0);
  });

  test("the author can delete their own comment", async ({ page, context }) => {
    const submitter = await newUser("cmt-sub2");
    const commenter = await newUser("cmt-two");
    const replier = await newUser("cmt-two-reply");
    const event = await newApprovedEvent("E2E Deletable Comment Event", submitter.id);
    await signInLocal(context, test.info(), commenter);

    await page.goto(`/e/${event.slug}`);
    await page.getByPlaceholder("Add a comment…").fill("Oops, wrong event");
    await page.getByRole("button", { name: "Post", exact: true }).click();
    await expect(page.getByText("Oops, wrong event")).toBeVisible();

    // The app's own connection sees the insert as soon as the UI updates, but a fresh direct
    // connection (this test's `sql`) can briefly lag behind on this local stack - poll for it
    // rather than assuming it is already visible.
    let parentId: string | undefined;
    await expect(async () => {
      const [row] = await sql<{ id: string }[]>`select id from public.comments where event_id = ${event.id}`;
      expect(row).toBeTruthy();
      parentId = row.id;
    }).toPass({ timeout: 5000 });

    // A comment with no replies vanishes from the list entirely once deleted; one with a live
    // reply keeps its "Comment deleted" placeholder so the reply stays nested (FR-CMT-6).
    await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: replier.id, role: "authenticated" })}, true)`;
      await tx`insert into public.comments (event_id, parent_id, body) values (${event.id}, ${parentId!}, 'Keeping this thread alive')`;
    });

    await page.reload();
    await page.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("Comment deleted")).toBeVisible();
    await expect(page.getByText("Keeping this thread alive")).toBeVisible();
  });

  test("a logged-out visitor sees only the first 3 comments and a login prompt", async ({ page }) => {
    const submitter = await newUser("cmt-sub3");
    const event = await newApprovedEvent("E2E Gated Comments Event", submitter.id);
    // Four different authors, one comment each: public.comments' 3-per-30s rate limit (FR-CMT-5)
    // would otherwise reject a 4th comment from the same author this soon.
    for (let g = 1; g <= 4; g++) {
      const author = await newUser(`cmt-gate${g}`);
      await sql.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: author.id, role: "authenticated" })}, true)`;
        await tx`insert into public.comments (event_id, body) values (${event.id}, ${"Comment " + g})`;
      });
    }

    await page.goto(`/e/${event.slug}`);
    await expect(page.getByText("Comment 1")).toBeVisible();
    await expect(page.getByText("Comment 2")).toBeVisible();
    await expect(page.getByText("Comment 3")).toBeVisible();
    await expect(page.getByText("Comment 4")).not.toBeVisible();
    await expect(page.getByText("Log in to see all 4 comments")).toBeVisible();
  });

  test("a logged-in user can report a comment, and the admin queue shows it under its event", async ({
    page,
    context,
  }) => {
    const submitter = await newUser("cmt-sub4");
    const reporter = await newUser("cmt-reporter");
    const admin = await newUser("cmt-admin");
    await sql`insert into public.user_roles (user_id, role) values (${admin.id}, 'admin')`;
    const event = await newApprovedEvent("E2E Reportable Comment Event", submitter.id);
    await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: submitter.id, role: "authenticated" })}, true)`;
      await tx`insert into public.comments (event_id, body) values (${event.id}, 'Spammy link here')`;
    });

    await signInLocal(context, test.info(), reporter);
    await page.goto(`/e/${event.slug}`);
    await page.getByRole("button", { name: "Report", exact: true }).click();
    await page.getByTestId("comment-report-form").getByLabel("Spam").check();
    await page.getByTestId("comment-report-form").getByRole("button", { name: "Report", exact: true }).click();
    await expect(page.getByText("Thanks, we'll take a look.")).toBeVisible();

    await signInLocal(context, test.info(), admin);
    await page.goto("/admin/reports");
    const card = page.getByTestId("report-card").filter({ hasText: "E2E Reportable Comment Event" });
    await expect(card).toBeVisible();
    await expect(card.getByText("Spam")).toBeVisible();

    await card.getByRole("button", { name: "Mark actioned" }).click();
    await expect(card).toHaveCount(0);

    const [row] = await sql<{ hidden: boolean }[]>`
      select hidden from public.comments where event_id = ${event.id}`;
    expect(row.hidden).toBe(true);
  });

  test("the event owner can hide a comment directly, and an admin can unhide it from the queue", async ({
    page,
    context,
  }) => {
    const owner = await newUser("cmt-owner");
    const commenter = await newUser("cmt-three");
    const reporter = await newUser("cmt-reporter2");
    const admin = await newUser("cmt-admin2");
    await sql`insert into public.user_roles (user_id, role) values (${admin.id}, 'admin')`;
    const event = await newApprovedEvent("E2E Owner Hide Event", owner.id);
    await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: commenter.id, role: "authenticated" })}, true)`;
      await tx`insert into public.comments (event_id, body) values (${event.id}, 'A fine comment')`;
    });
    const [comment] = await sql<{ id: string }[]>`select id from public.comments where event_id = ${event.id}`;

    await signInLocal(context, test.info(), owner);
    await page.goto(`/e/${event.slug}`);
    await page.getByRole("button", { name: "Hide" }).click();
    await expect(page.getByText("Comment hidden by moderator")).toBeVisible();

    // Reported after being hidden directly by the owner (no report resolution involved yet).
    await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: reporter.id, role: "authenticated" })}, true)`;
      await tx`insert into public.reports (target_type, target_id, reason) values ('comment', ${comment.id}, 'spam')`;
    });

    await signInLocal(context, test.info(), admin);
    await page.goto("/admin/reports");
    const card = page.getByTestId("report-card").filter({ hasText: "E2E Owner Hide Event" });
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "Unhide" }).click();
    await expect(card).toHaveCount(0);

    const [row] = await sql<{ hidden: boolean }[]>`select hidden from public.comments where id = ${comment.id}`;
    expect(row.hidden).toBe(false);
    const openReports = await sql`select 1 from public.reports where target_id = ${comment.id} and status = 'open'`;
    expect(openReports).toHaveLength(0);
  });

  test("comments are rejected on an event that ended over 30 days ago (FR-CMT-11)", async () => {
    const submitter = await newUser("cmt-sub5");
    const commenter = await newUser("cmt-four");
    const [event] = await sql<{ id: string }[]>`
      insert into public.events (type, topics, title, summary, starts_at, ends_at, mode,
        registration_mode, status, submitted_by, created_by, approved_at)
      values ('meetups', '{web}', 'E2E Long Ended Comment Event', 'A summary of this test event.',
        now() - interval '32 days', now() - interval '31 days', 'online', 'none', 'approved',
        ${submitter.id}, ${submitter.id}, now())
      returning id`;
    eventIds.push(event.id);

    await expect(
      sql.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: commenter.id, role: "authenticated" })}, true)`;
        await tx`insert into public.comments (event_id, body) values (${event.id}, 'Too late')`;
      }),
    ).rejects.toThrow(/comments_closed/);
  });
});
