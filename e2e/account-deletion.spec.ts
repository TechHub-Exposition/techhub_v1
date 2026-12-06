import type postgres from "postgres";
import { expect, test } from "./fixtures";
import {
  connectLocalDb,
  createLocalUser,
  localSupabaseEnabled,
  localSupabaseSkipReason,
  signInLocal,
} from "./local-supabase";

/**
 * FR-LEGAL-3 (#75): delete the account from /me, including the owns_page refusal (FR-PAGE-4).
 * LOCAL SUPABASE ONLY: see e2e/local-supabase.ts for how to run it.
 */
test.describe("account deletion", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  test.beforeAll(() => {
    sql = connectLocalDb();
  });
  test.afterAll(async () => {
    await sql?.end();
  });

  const createUser = () => createLocalUser(sql, { prefix: "del" });

  test("deletes the account, signs out, and the user's comments show as Deleted user", async ({ page, context }) => {
    const user = await createUser();
    const [event] = await sql<{ id: string }[]>`
      select id from public.events
      where status = 'approved' and cancelled_at is null and ends_at > now() limit 1`;
    test.skip(!event, "Seed has no open approved event to comment on");
    const body = `Comment before deleting ${user.id}`;
    // Comment as the user (the insert trigger takes the author from the JWT claims).
    await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user.id, role: "authenticated" })}, true)`;
      await tx`insert into public.comments (event_id, body) values (${event.id}, ${body})`;
    });

    await signInLocal(context, test.info(), user);
    await page.goto("/me");
    await page.getByTestId("delete-account-link").click();
    await expect(page).toHaveURL(/\/me\/delete$/);
    await expect(page.getByTestId("owns-pages")).toHaveCount(0);

    // Wrong confirmation: nothing happens.
    await page.getByLabel(/Type your handle/).fill("not-my-handle");
    await page.getByRole("button", { name: "Delete my account" }).click();
    await expect(page.locator("#confirm-error")).toHaveText("That doesn't match your handle.");
    expect((await sql`select 1 from auth.users where id = ${user.id}`).length).toBe(1);

    await page.getByLabel(/Type your handle/).fill(`@${user.handle}`);
    await page.getByRole("button", { name: "Delete my account" }).click();
    await expect(page).toHaveURL(/\/account-deleted$/);
    await expect(page.getByTestId("account-deleted")).toBeVisible();

    expect((await sql`select 1 from auth.users where id = ${user.id}`).length).toBe(0);
    expect((await sql`select 1 from public.profiles where id = ${user.id}`).length).toBe(0);
    // Signed out: the session cookie is gone, so /me goes to login.
    await page.goto("/me");
    await expect(page).toHaveURL(/\/login\?next=\/me$/);

    const rows = await sql<{ author_deleted: boolean; author_handle: string | null }[]>`
      select author_deleted, author_handle from public.list_comments(${event.id})
      where body = ${body}`;
    expect(rows).toEqual([{ author_deleted: true, author_handle: null }]);
  });

  test("a page owner is told to transfer the page first, and the account stays", async ({ page, context }) => {
    const user = await createUser();
    await signInLocal(context, test.info(), user);
    await page.goto("/me/delete");
    await expect(page.getByTestId("owns-pages")).toHaveCount(0);

    // The user gets a page after the screen loaded: the database refuses (P0001 owns_page).
    const pageHandle = `del_${user.id.slice(0, 8)}`;
    await sql`
      insert into public.pages (handle, name, type, description, status, owner_id, created_by)
      values (${pageHandle}, 'Owned Page', 'community', 'A test page for the delete flow.', 'approved',
        ${user.id}, ${user.id})`;
    try {
      await page.getByLabel(/Type your handle/).fill(user.handle);
      await page.getByRole("button", { name: "Delete my account" }).click();
      await expect(page.locator("#confirm-error")).toContainText("You still own a page");
      expect((await sql`select 1 from auth.users where id = ${user.id}`).length).toBe(1);

      // On a fresh load the page is listed and the button is disabled.
      await page.reload();
      await expect(page.getByTestId("owns-pages")).toContainText("Owned Page");
      await expect(page.getByRole("button", { name: "Delete my account" })).toBeDisabled();
    } finally {
      await sql`delete from public.pages where handle = ${pageHandle}`;
      await sql`delete from auth.users where id = ${user.id}`;
    }
  });
});
