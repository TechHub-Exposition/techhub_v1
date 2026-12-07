import postgres from "postgres";
import { expect, test } from "./fixtures";
import { connectLocalDb, createLocalUser, localSupabaseEnabled, localSupabaseSkipReason, signInLocal } from "./local-supabase";

/**
 * FR-SUB-1..3, -7, FR-TYPE-9 (#26): the type-driven submission form. LOCAL SUPABASE ONLY, see
 * local-supabase.ts. Uses Cloudflare's always-passes Turnstile test site key (NEXT_PUBLIC_TURNSTILE_SITE_KEY
 * in .env.local), which renders and submits without interaction - but still needs real network
 * access to challenges.cloudflare.com.
 */
test.describe("event submission form", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  test.beforeAll(() => {
    sql = connectLocalDb();
  });
  test.afterAll(async () => {
    await sql?.end();
  });

  test("a signed-in user can submit a meetup with a speaker and it lands pending", async ({ page, context }, testInfo) => {
    testInfo.setTimeout(60000); // the Turnstile widget's own round trip can take a while
    const user = await createLocalUser(sql, { prefix: "evt-submit" });
    try {
      await signInLocal(context, testInfo, user);
      await page.goto("/submit");

      await page.getByRole("button", { name: "Meetup / Talk" }).click();

      await page.getByLabel("Title").fill("E2E Submitted Meetup");
      await page.getByLabel("Summary", { exact: true }).fill("A meetup submitted end to end by the Playwright suite.");
      await page.getByLabel("Starts").fill("2026-12-22T18:00");
      await page.getByLabel("Ends").fill("2026-12-22T20:00");
      await page.getByLabel("Format").selectOption("online");
      await page.getByLabel("Registration", { exact: true }).selectOption("none");
      await page.getByRole("checkbox", { name: "AI & Machine Learning" }).check();

      await page.getByRole("button", { name: "Add a person" }).click();
      await page.getByLabel("Name").fill("Nimali Perera");

      // The Turnstile widget calls back on its own with the always-passes test site key; wait for
      // the submit button to stop being disabled instead of racing a fixed timeout.
      const submit = page.getByRole("button", { name: "Submit event" });
      await expect(submit).toBeEnabled({ timeout: 15000 });
      await submit.click();

      await expect(page.getByText("Submitted - usually reviewed within 24 hours.")).toBeVisible({ timeout: 10000 });

      const [event] = await sql<{ id: string; status: string; title: string }[]>`
        select id, status, title from public.events where title = 'E2E Submitted Meetup'`;
      expect(event.status).toBe("pending");

      const [person] = await sql<{ name: string; role: string }[]>`
        select name, role from public.event_people where event_id = ${event.id}`;
      expect(person).toMatchObject({ name: "Nimali Perera", role: "speaker" });
    } finally {
      // A fresh connection: the Turnstile round trip can leave the long-lived `sql` connection
      // idle long enough that it drops before cleanup runs.
      const cleanup = connectLocalDb();
      await cleanup`delete from public.events where title = 'E2E Submitted Meetup'`;
      await cleanup`delete from auth.users where id = ${user.id}`;
      await cleanup.end();
    }
  });
});
