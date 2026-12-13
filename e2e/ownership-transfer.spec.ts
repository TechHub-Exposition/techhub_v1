import postgres from "postgres";
import { expect, test } from "./fixtures";
import { connectLocalDb, createLocalUser, localSupabaseEnabled, localSupabaseSkipReason, signInLocal } from "./local-supabase";

/** FR-SUB-11, FR-SUB-12 (#32): ownership transfer. LOCAL SUPABASE ONLY, see local-supabase.ts. */
test.describe("ownership transfer", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  test.beforeAll(() => {
    sql = connectLocalDb();
  });
  test.afterAll(async () => {
    await sql?.end();
  });

  async function createApprovedEvent(submitterId: string, titleSuffix: string) {
    const [event] = await sql<{ id: string; slug: string }[]>`
      insert into public.events (type, topics, title, summary, starts_at, ends_at, mode,
        registration_mode, status, submitted_by, created_by, approved_at)
      values ('meetups', '{web}', ${`E2E Transfer Event ${titleSuffix}`},
        'An approved event used to test ownership transfer.',
        now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none',
        'approved', ${submitterId}, ${submitterId}, now())
      returning id, slug`;
    return event;
  }

  test("the owner starts a transfer and the recipient accepts it from their inbox", async ({ page, context }, testInfo) => {
    const owner = await createLocalUser(sql, { prefix: "xfer-owner" });
    const recipient = await createLocalUser(sql, { prefix: "xfer-recip" });
    const event = await createApprovedEvent(owner.id, "Accept");
    try {
      await signInLocal(context, testInfo, owner);
      await page.goto("/me/submissions");
      const card = page.getByTestId("submission").filter({ hasText: "E2E Transfer Event Accept" });
      await card.getByRole("button", { name: "Transfer" }).click();
      await card.getByLabel("New owner's handle").fill(recipient.handle);
      await card.getByRole("button", { name: "Send transfer" }).click();
      await expect(card.getByText(`Transfer to @${recipient.handle} pending acceptance.`)).toBeVisible();

      const [open] = await sql<{ status: string }[]>`
        select status from public.ownership_transfers where target_id = ${event.id} and status = 'open'`;
      expect(open.status).toBe("open");

      await signInLocal(context, testInfo, recipient);
      await page.goto("/me/submissions");
      await expect(page.getByTestId("transfer-inbox")).toContainText("E2E Transfer Event Accept");
      await page.getByTestId("transfer-inbox").getByRole("button", { name: "Accept" }).click();
      await expect(page.getByTestId("transfer-inbox")).not.toBeVisible();

      const [row] = await sql<{ submitted_by: string }[]>`
        select submitted_by from public.events where id = ${event.id}`;
      expect(row.submitted_by).toBe(recipient.id);
    } finally {
      // A fresh connection: switching between two signed-in users can leave the long-lived `sql`
      // connection idle long enough that it drops before cleanup runs (see event-submit.spec.ts).
      const cleanup = connectLocalDb();
      await cleanup`delete from public.events where id = ${event.id}`;
      await cleanup`delete from auth.users where id in (${owner.id}, ${recipient.id})`;
      await cleanup.end();
    }
  });

  test("an admin moves an event to a new owner through the assisted transfer form (FR-SUB-12)", async ({ page, context }, testInfo) => {
    const admin = await createLocalUser(sql, { prefix: "xfer-admin" });
    const owner = await createLocalUser(sql, { prefix: "xfer-unreach" });
    const recipient = await createLocalUser(sql, { prefix: "xfer-newcomm" });
    await sql`insert into public.user_roles (user_id, role) values (${admin.id}, 'admin')`;
    const event = await createApprovedEvent(owner.id, "Assisted");
    try {
      await signInLocal(context, testInfo, admin);
      await page.goto("/admin");
      await page.getByLabel("Event slug").fill(event.slug);
      await page.getByLabel("New owner's handle").fill(recipient.handle);
      await page.getByLabel("Reason (evidence)").fill("Club handed over via its official Instagram account.");
      await page.getByRole("button", { name: "Transfer" }).click();
      await expect(page.getByText("Transferred.")).toBeVisible();

      const [row] = await sql<{ submitted_by: string }[]>`
        select submitted_by from public.events where id = ${event.id}`;
      expect(row.submitted_by).toBe(recipient.id);
      const [audit] = await sql<{ reason: string | null }[]>`
        select reason from public.ownership_transfers where target_id = ${event.id} and assisted = true`;
      expect(audit.reason).toContain("Instagram");

      // FR-SUB-12: the previous owner still sees the change and its reason, even though the
      // transfer landed `accepted` and never showed up in their "open" inbox.
      await signInLocal(context, testInfo, owner);
      await page.goto("/me/submissions");
      const movedList = page.getByTestId("transfer-moved-list");
      await expect(movedList).toContainText("E2E Transfer Event Assisted");
      await expect(movedList).toContainText(`Moved to @${recipient.handle}`);
      await expect(movedList).toContainText("Instagram");
    } finally {
      await sql`delete from public.events where id = ${event.id}`;
      await sql`delete from auth.users where id in (${admin.id}, ${owner.id}, ${recipient.id})`;
    }
  });

  test("an admin moves a page to a new owner through the assisted transfer form (FR-SUB-12, FR-PAGE-4)", async ({ page, context }, testInfo) => {
    const admin = await createLocalUser(sql, { prefix: "xfer-padmin" });
    const owner = await createLocalUser(sql, { prefix: "xfer-powner" });
    const recipient = await createLocalUser(sql, { prefix: "xfer-precip" });
    await sql`insert into public.user_roles (user_id, role) values (${admin.id}, 'admin')`;
    const handle = `e2e_xfer_${Date.now().toString(36)}`;
    // No JWT here, so pages_before_insert keeps the status we set (seed/import path) and
    // pages_after_insert makes created_by the page's owner in page_members (FR-PAGE-7).
    const [pg] = await sql<{ id: string }[]>`
      insert into public.pages (handle, name, type, description, status, created_by)
      values (${handle}, 'E2E Transfer Page', 'community', 'A page used to test assisted transfer.',
        'approved', ${owner.id})
      returning id`;
    try {
      await signInLocal(context, testInfo, admin);
      await page.goto("/admin");
      await page.getByLabel("Type", { exact: true }).selectOption("page");
      await page.getByLabel("Page handle").fill(handle);
      await page.getByLabel("New owner's handle").fill(recipient.handle);
      await page.getByLabel("Reason (evidence)").fill("Committee handover confirmed by the club's official email.");
      await page.getByRole("button", { name: "Transfer" }).click();
      await expect(page.getByText("Transferred.")).toBeVisible();

      const [audit] = await sql<{ from_user: string; to_user: string }[]>`
        select from_user, to_user from public.ownership_transfers where target_id = ${pg.id} and assisted = true`;
      expect(audit.from_user).toBe(owner.id);
      expect(audit.to_user).toBe(recipient.id);
    } finally {
      await sql`delete from public.pages where id = ${pg.id}`;
      await sql`delete from auth.users where id in (${admin.id}, ${owner.id}, ${recipient.id})`;
    }
  });
});
