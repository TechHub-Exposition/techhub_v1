import type postgres from "postgres";
import { expect, test } from "./fixtures";
import { connectLocalDb, createLocalUser, localSupabaseEnabled, localSupabaseSkipReason, signInLocal, type LocalUser } from "./local-supabase";

test("For you asks a visitor to sign in and returns them to the filter (FR-PRO-7)", async ({ page }) => {
  await page.goto("/feed?foryou=1");
  await expect(page.getByText("Sign in to see upcoming events that match your interests.")).toBeVisible();
  await expect(page.locator(".event-empty-state").getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login?next=%2Ffeed%3Fforyou%3D1");
});

/** LOCAL SUPABASE ONLY: see e2e/local-supabase.ts for how to run it. */
test.describe("For you, signed in (FR-PRO-7)", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  let user: LocalUser;
  const slugs: string[] = [];
  test.beforeAll(async () => {
    sql = connectLocalDb();
    user = await createLocalUser(sql, { prefix: "foryou" });
    for (const topic of ["ai-ml", "security", "blockchain"]) {
      const [event] = await sql<{ slug: string }[]>`
        insert into public.events (type, topics, title, summary, starts_at, ends_at, mode,
          registration_mode, status, submitted_by, created_by, approved_at)
        values ('meetups', ${[topic]}, ${`E2E For You ${topic}`}, 'A summary of this test event.',
          now() + interval '1 hour', now() + interval '2 hours', 'online', 'none', 'approved', ${user.id}, ${user.id}, now())
        returning slug`;
      slugs.push(event.slug);
    }
  });
  test.afterAll(async () => {
    if (slugs.length) await sql`delete from public.events where slug in ${sql(slugs)}`;
    if (user) await sql`delete from auth.users where id = ${user.id}`;
    await sql?.end();
  });

  test("points to the profile until interests are chosen, then shows only those topics", async ({ page, context }, info) => {
    await signInLocal(context, info, user);
    await page.goto("/feed?foryou=1");
    await page.getByRole("link", { name: "Choose interests" }).click();
    await expect(page).toHaveURL(/\/me#interests$/);
    await expect(page.locator("#interests")).toBeInViewport();

    await sql`update public.profile_private set interests = '{ai-ml,security}' where user_id = ${user.id}`;
    await page.goto("/feed?foryou=1");
    await expect(page.locator(".feed-entries [data-event-slug]").first()).toBeVisible();
    const shown = await page.locator(".feed-entries [data-event-slug]").evaluateAll((cards) => cards.map((c) => c.getAttribute("data-event-slug")!));
    expect(shown).toEqual(expect.arrayContaining(slugs.slice(0, 2)));
    const rows = await sql<{ slug: string; topics: string[] }[]>`select slug, topics from public.events where slug in ${sql(shown)}`;
    expect(rows.filter((r) => !r.topics.some((t) => ["ai-ml", "security"].includes(t)))).toEqual([]);
  });
});
