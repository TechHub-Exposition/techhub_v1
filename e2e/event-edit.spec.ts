import postgres from "postgres";
import { expect, test } from "./fixtures";
import { connectLocalDb, createLocalUser, localSupabaseEnabled, localSupabaseSkipReason, signInLocal } from "./local-supabase";

/** FR-SUB-8, -9 (#30): the owner's edit form and cancel button. LOCAL SUPABASE ONLY, see local-supabase.ts. */
test.describe("event edit and cancel", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  test.beforeAll(() => {
    sql = connectLocalDb();
  });
  test.afterAll(async () => {
    await sql?.end();
  });

  // An untrusted submitter (no verified account/page, so event_is_trusted is false): a
  // non-sensitive edit (summary) stays approved, a sensitive one (title) re-pends for review.
  async function createApprovedEvent(submitterId: string, titleSuffix: string) {
    const [event] = await sql<{ id: string; slug: string }[]>`
      insert into public.events (type, topics, title, summary, starts_at, ends_at, mode,
        registration_mode, status, submitted_by, created_by, approved_at)
      values ('meetups', '{web}', ${`E2E Edit Event ${titleSuffix}`},
        'An approved event used to test the owner edit form.',
        now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none',
        'approved', ${submitterId}, ${submitterId}, now())
      returning id, slug`;
    return event;
  }

  test("the owner can save a non-sensitive edit and it stays approved", async ({ page, context }, testInfo) => {
    const owner = await createLocalUser(sql, { prefix: "evt-edit" });
    const event = await createApprovedEvent(owner.id, "Summary Edit");
    try {
      await signInLocal(context, testInfo, owner);
      await page.goto(`/me/events/${event.slug}/edit`);
      await expect(page.getByLabel("Summary")).toBeVisible();

      await page.getByLabel("Summary").fill("An updated summary for this approved event.");
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.getByText("Saved.")).toBeVisible();

      const [row] = await sql<{ status: string; summary: string }[]>`
        select status, summary from public.events where id = ${event.id}`;
      expect(row.status).toBe("approved");
      expect(row.summary).toBe("An updated summary for this approved event.");
    } finally {
      await sql`delete from public.events where id = ${event.id}`;
      await sql`delete from auth.users where id = ${owner.id}`;
    }
  });

  test("a sensitive edit from an untrusted owner sends the event back for review", async ({ page, context }, testInfo) => {
    const owner = await createLocalUser(sql, { prefix: "evt-review" });
    const event = await createApprovedEvent(owner.id, "Title Edit");
    try {
      await signInLocal(context, testInfo, owner);
      await page.goto(`/me/events/${event.slug}/edit`);

      await page.getByLabel("Title").fill("E2E Edit Event Title Edit, Updated");
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(
        page.getByText("Changes saved. Your event is awaiting review and will be public once approved."),
      ).toBeVisible();

      const [row] = await sql<{ status: string }[]>`select status from public.events where id = ${event.id}`;
      expect(row.status).toBe("pending");
    } finally {
      await sql`delete from public.events where id = ${event.id}`;
      await sql`delete from auth.users where id = ${owner.id}`;
    }
  });

  test("the owner can cancel an approved event from the danger zone", async ({ page, context }, testInfo) => {
    const owner = await createLocalUser(sql, { prefix: "evt-cancel" });
    const event = await createApprovedEvent(owner.id, "Cancel");
    try {
      await signInLocal(context, testInfo, owner);
      await page.goto(`/me/events/${event.slug}/edit`);
      await expect(page.getByText("Danger zone")).toBeVisible();

      page.once("dialog", (dialog) => dialog.accept());
      await page.getByRole("button", { name: "Cancel event" }).click();
      await expect(page.getByText("This event has been cancelled.")).toBeVisible();

      const [row] = await sql<{ cancelled_at: string | null }[]>`
        select cancelled_at from public.events where id = ${event.id}`;
      expect(row.cancelled_at).not.toBeNull();
    } finally {
      await sql`delete from public.events where id = ${event.id}`;
      await sql`delete from auth.users where id = ${owner.id}`;
    }
  });
});
