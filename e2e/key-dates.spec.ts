import type postgres from "postgres";
import { messages } from "../src/lib/messages/en";
import { expect, test } from "./fixtures";
import { connectLocalDb, createLocalUser, localSupabaseEnabled, localSupabaseSkipReason, signInLocal, type LocalUser } from "./local-supabase";

const m = messages.keyDates;

/** FR-TYPE-18..21: key dates in the organizer form and on the event page. LOCAL SUPABASE ONLY, see local-supabase.ts. */
test.describe("key dates", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  let owner: LocalUser;
  let event: { id: string; slug: string };
  test.beforeAll(async () => {
    sql = connectLocalDb();
  });
  test.beforeEach(async () => {
    owner = await createLocalUser(sql, { prefix: "key-dates" });
    [event] = await sql<{ id: string; slug: string }[]>`
      insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode,
        registration_url, status, submitted_by, created_by, approved_at)
      values ('hackathons', '{web}', 'E2E Key Dates Hackathon', 'An approved event used to test key dates.',
        now() + interval '30 days', now() + interval '31 days', 'online', 'url', 'https://example.com/enter',
        'approved', ${owner.id}, ${owner.id}, now())
      returning id, slug`;
  });
  test.afterEach(async () => {
    await sql`delete from public.events where id = ${event.id}`;
    await sql`delete from auth.users where id = ${owner.id}`;
  });
  test.afterAll(async () => {
    await sql?.end();
  });

  const day = (offset: number) => new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);

  test("the owner fills the ready-made dates, previews the timeline and saves without a new review", async ({ page, context }, testInfo) => {
    await signInLocal(context, testInfo, owner);
    await page.goto(`/me/events/${event.slug}/edit`);
    await page.getByRole("button", { name: m.form.useSet }).click();

    const row = (name: string) => page.getByRole("group", { name, exact: true });
    await expect(row(m.presets.final)).toContainText(m.form.sameAsStart);
    await row(m.presets.registrationCloses).getByLabel(m.form.date).fill(day(10));
    await expect(page.getByText(m.form.previewHint(1))).toBeVisible();
    await row(m.presets.workshop).getByLabel(m.form.date).fill(day(20));
    await row(m.presets.workshop).getByLabel(m.form.time).fill("17:00");
    await expect(page.getByRole("button", { name: new RegExp(`^${m.presets.workshop}, `) })).toBeVisible();

    await page.getByRole("button", { name: messages.eventEdit.save }).click();
    await expect(page.getByText(messages.eventEdit.saved, { exact: true })).toBeVisible();
    const stored = () => sql<{ kind: string; title: string; has_time: boolean }[]>`
      select kind, title, has_time from public.event_key_dates where event_id = ${event.id} order by at`;
    expect(await stored()).toEqual([
      { kind: "registration_closes", title: m.presets.registrationCloses, has_time: false },
      { kind: "other", title: m.presets.workshop, has_time: true },
      { kind: "main_event", title: m.presets.final, has_time: true },
    ]);
    const [{ status }] = await sql<{ status: string }[]>`select status from public.events where id = ${event.id}`;
    expect(status).toBe("approved");

    // Reopening shows the saved rows; removing one deletes it.
    await page.reload();
    await expect(row(m.presets.workshop).getByLabel(m.form.time)).toHaveValue("17:00");
    await page.getByRole("button", { name: m.form.removeLabel(m.presets.workshop) }).click();
    await page.getByRole("button", { name: messages.eventEdit.save }).click();
    await expect(page.getByText(messages.eventEdit.saved, { exact: true })).toBeVisible();
    expect(await stored()).toHaveLength(2);
  });

  test("the event page shows the timeline and closes registration", async ({ page }) => {
    await sql`insert into public.event_key_dates (event_id, kind, title, at) values
      (${event.id}, 'registration_opens', 'Registration opens', now() - interval '20 days'),
      (${event.id}, 'registration_closes', 'Registration closes', now() - interval '2 days'),
      (${event.id}, 'other', 'Workshop', now() + interval '5 days')`;
    await page.goto(`/e/${event.slug}`);
    const registration = page.locator("#registration");
    await expect(registration).toContainText(m.registrationClosed);
    await expect(registration.getByRole("link")).toHaveText(`${messages.eventDetail.visit} example.com`);
    await expect(page.getByRole("link", { name: messages.eventDetail.registerLabel("example.com") })).toHaveCount(0);

    const timeline = page.getByRole("group", { name: m.heading });
    await expect(timeline).toContainText(m.nextUp);
    await expect(timeline.getByRole("button")).toHaveCount(4);
    await timeline.getByRole("button", { name: /^Registration opens, .*, done$/ }).click();
    await expect(timeline.locator(".key-dates-title")).toHaveText("Registration opens");
    await expect(timeline).toContainText(m.stillToCome);
  });
});
