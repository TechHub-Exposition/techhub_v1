import type postgres from "postgres";
import { expect, test } from "./fixtures";
import { connectLocalDb, createLocalUser, localSupabaseEnabled, localSupabaseSkipReason, signInLocal, type LocalUser } from "./local-supabase";

/** FR-SEO-13 (#101): "Listed on Techhub" link. LOCAL SUPABASE ONLY: see e2e/local-supabase.ts. */
test.describe("listing snippet", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  let user: LocalUser;
  const slugs: string[] = [];
  test.beforeAll(async () => {
    sql = connectLocalDb();
    user = await createLocalUser(sql, { prefix: "snippet" });
    for (const status of ["approved", "pending"]) {
      const [event] = await sql<{ slug: string }[]>`
        insert into public.events (type, topics, title, summary, starts_at, ends_at, mode,
          registration_mode, status, submitted_by, created_by, approved_at)
        values ('meetups', '{web}', ${`E2E Snippet ${status}`}, 'A summary of this test event.',
          now() + interval '9 days', now() + interval '10 days', 'online', 'none', ${status}, ${user.id}, ${user.id},
          ${status === "approved" ? sql`now()` : null})
        returning slug`;
      slugs.push(event.slug);
    }
  });
  test.afterAll(async () => {
    if (slugs.length) await sql`delete from public.events where slug in ${sql(slugs)}`;
    if (user) await sql`delete from auth.users where id = ${user.id}`;
    await sql?.end();
  });

  test("an approved event offers a copyable link to its public page; a pending one does not", async ({ page, context }, info) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await signInLocal(context, info, user);
    await page.goto("/me/submissions");
    const row = (title: string) => page.getByTestId("submission").filter({ hasText: title });
    await expect(row("E2E Snippet pending").getByTestId("listing-snippet")).toHaveCount(0);

    const panel = row("E2E Snippet approved").getByTestId("listing-snippet");
    await panel.locator("summary").click();
    await panel.getByRole("button", { name: "Copy Markdown" }).click();
    await expect(panel.getByRole("status")).toHaveText("Markdown copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`[Listed on Techhub](https://techhub.exposition.lk/e/${slugs[0]})`);
  });
});
