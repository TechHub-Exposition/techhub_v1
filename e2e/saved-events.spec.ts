import type postgres from "postgres";
import { messages } from "../src/lib/messages/en";
import { expect, test } from "./fixtures";
import { connectLocalDb, createLocalUser, localSupabaseEnabled, localSupabaseSkipReason, signInLocal } from "./local-supabase";

/** FR-RX-6: the private Saved events page. LOCAL SUPABASE ONLY, see local-supabase.ts. */
test.describe("saved events", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  test.beforeAll(() => { sql = connectLocalDb(); });
  test.afterAll(async () => { await sql?.end(); });

  test("lists only my events, soonest first, and removes one", async ({ page, context }, testInfo) => {
    const host = await createLocalUser(sql, { prefix: "saved-host" });
    const me = await createLocalUser(sql, { prefix: "saved-me" });
    const other = await createLocalUser(sql, { prefix: "saved-other" });
    const addEvent = async (title: string, days: number) => {
      const [event] = await sql<{ id: string }[]>`
        insert into public.events (type, topics, title, summary, starts_at, ends_at, mode,
          registration_mode, status, submitted_by, created_by, approved_at)
        values ('meetups', '{web}', ${title}, 'A summary of this test event.', now() + ${days} * interval '1 day',
          now() + ${days} * interval '1 day' + interval '2 hours', 'online', 'none', 'approved', ${host.id}, ${host.id}, now())
        returning id`;
      return event.id;
    };
    const react = (user: string, event: string, kind: string) =>
      sql`insert into public.reactions (user_id, event_id, kind) values (${user}, ${event}, ${kind})`;
    try {
      const [later, sooner, canceled, notMine] = [
        await addEvent("Saved Later", 20), await addEvent("Saved Sooner", 10),
        await addEvent("Saved Canceled", 15), await addEvent("Saved By Someone Else", 12),
      ];
      await react(me.id, later, "interested");
      await react(me.id, sooner, "going");
      await react(me.id, canceled, "going");
      await react(other.id, notMine, "going");
      await sql`update public.events set cancelled_at = now() where id = ${canceled}`;

      await page.goto("/me/saved");
      await expect(page).toHaveURL(/\/login\?next=/);

      await signInLocal(context, testInfo, me);
      await page.goto("/me/saved");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(messages.savedEvents.title);
      const rows = page.getByTestId("saved-event");
      await expect(rows.locator("h3")).toHaveText(["Saved Sooner", "Saved Canceled", "Saved Later"]);
      await expect(rows.nth(0)).toContainText(messages.reactions.going);
      await expect(rows.nth(1)).toContainText(messages.savedEvents.canceled);
      await expect(rows.nth(2)).toContainText(messages.reactions.interested);

      await page.getByRole("button", { name: messages.reactions.removeLabel("Saved Sooner") }).click();
      await expect(rows.locator("h3")).toHaveText(["Saved Canceled", "Saved Later"]);
      expect(await sql`select 1 from public.reactions where user_id = ${me.id}`).toHaveLength(2);
    } finally {
      await sql`delete from public.events where submitted_by = ${host.id}`;
      await sql`delete from auth.users where id in ${sql([host.id, me.id, other.id])}`;
    }
  });
});
