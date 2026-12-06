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
 * FR-VER-7 (#37): reporting an event and the admin reports queue.
 * LOCAL SUPABASE ONLY: see e2e/local-supabase.ts for how to run it.
 */
test.describe("event reports", () => {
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

  test("a logged-in user can report an event, and a second report on it fails", async ({ page, context }) => {
    const submitter = await newUser("rep-sub");
    const reporter = await newUser("rep-one");
    const event = await newApprovedEvent("E2E Reportable Event", submitter.id);
    await signInLocal(context, test.info(), reporter);

    await page.goto(`/e/${event.slug}`);
    await page.getByRole("button", { name: "Report this event" }).click();
    await page.getByLabel("Spam").check();
    await page.getByRole("button", { name: "Submit report" }).click();
    await expect(page.getByText("Thanks, we'll take a look.")).toBeVisible();

    const [row] = await sql<{ status: string; priority: string }[]>`
      select status, priority from public.reports where target_type = 'event' and target_id = ${event.id}`;
    expect(row).toEqual({ status: "open", priority: "normal" });

    // A second report by the same reporter on the same event is rejected (one per user per event).
    await page.reload();
    await page.getByRole("button", { name: "Report this event" }).click();
    await page.getByLabel("Duplicate of another event").check();
    await page.getByRole("button", { name: "Submit report" }).click();
    await expect(page.getByText("You've already reported this event.")).toBeVisible();

    const rows = await sql`select 1 from public.reports where target_type = 'event' and target_id = ${event.id}`;
    expect(rows).toHaveLength(1);
  });

  test("a logged-out visitor is sent to log in instead of the report dialog", async ({ page }) => {
    const submitter = await newUser("rep-sub2");
    const event = await newApprovedEvent("E2E Logged Out Report Target", submitter.id);

    await page.goto(`/e/${event.slug}`);
    const link = page.getByRole("link", { name: "Report this event" });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", `/login?next=%2Fe%2F${event.slug}`);
  });

  test("an admin sees an open report in the reports queue and can resolve it", async ({ page, context }) => {
    const submitter = await newUser("rep-sub3");
    const reporter = await newUser("rep-two");
    const admin = await newUser("rep-admin");
    await sql`insert into public.user_roles (user_id, role) values (${admin.id}, 'admin')`;
    const event = await newApprovedEvent("E2E Admin Reports Queue Event", submitter.id);
    await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: reporter.id, role: "authenticated" })}, true)`;
      await tx`insert into public.reports (target_type, target_id, reason, note)
                values ('event', ${event.id}, 'scam', 'Looks like a phishing link')`;
    });

    await signInLocal(context, test.info(), admin);
    await page.goto("/admin/reports");
    const card = page.getByTestId("report-card").filter({ hasText: "E2E Admin Reports Queue Event" });
    await expect(card).toBeVisible();
    await expect(card.getByText("Scam or suspicious link")).toBeVisible();
    await expect(card.getByText("Looks like a phishing link")).toBeVisible();

    await card.getByRole("button", { name: "Dismiss" }).click();
    await expect(card).toHaveCount(0);

    const [row] = await sql<{ status: string }[]>`
      select status from public.reports where target_type = 'event' and target_id = ${event.id}`;
    expect(row.status).toBe("dismissed");
  });
});
