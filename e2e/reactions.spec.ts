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
 * FR-RX-1..5 (#41): Interested/Going reactions on the event detail page.
 * LOCAL SUPABASE ONLY: see e2e/local-supabase.ts for how to run it.
 */
test.describe("event reactions", () => {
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

  async function newEvent(
    title: string,
    submitterId: string,
    opts: { status?: "pending" | "approved" | "rejected"; endsInPast?: boolean } = {},
  ) {
    const status = opts.status ?? "approved";
    const startsAt = opts.endsInPast ? "now() - interval '3 hours'" : "now() + interval '10 days'";
    const endsAt = opts.endsInPast ? "now() - interval '1 hour'" : "now() + interval '10 days 2 hours'";
    const [event] = await sql<{ id: string; slug: string }[]>`
      insert into public.events (type, topics, title, summary, starts_at, ends_at, mode,
        registration_mode, status, submitted_by, created_by, approved_at)
      values ('meetups', '{web}', ${title}, 'A summary of this test event.', ${sql.unsafe(startsAt)},
        ${sql.unsafe(endsAt)}, 'online', 'none', ${status}, ${submitterId}, ${submitterId},
        ${status === "approved" ? sql.unsafe("now()") : null})
      returning id, slug`;
    eventIds.push(event.id);
    return event;
  }

  test("a logged-in user can mark Interested, then switch to Going (one row)", async ({ page, context }) => {
    const submitter = await newUser("rx-sub");
    const user = await newUser("rx-one");
    const event = await newEvent("E2E Reactable Event", submitter.id);
    await signInLocal(context, test.info(), user);

    await page.goto(`/e/${event.slug}`);
    await page.getByRole("button", { name: /^Interested/ }).click();
    await expect(page.getByRole("button", { name: /^Interested/ })).toHaveAttribute("aria-pressed", "true");

    let rows = await sql<{ kind: string }[]>`
      select kind from public.reactions where event_id = ${event.id} and user_id = ${user.id}`;
    expect(rows).toEqual([{ kind: "interested" }]);

    await page.getByRole("button", { name: /^Going/ }).click();
    await expect(page.getByRole("button", { name: /^Going/ })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: /^Interested/ })).toHaveAttribute("aria-pressed", "false");

    rows = await sql<{ kind: string }[]>`
      select kind from public.reactions where event_id = ${event.id} and user_id = ${user.id}`;
    expect(rows).toEqual([{ kind: "going" }]);
  });

  test("signing in restores a guest reaction once", async ({ page, context }) => {
    const owner = await newUser("rx-owner");
    const user = await newUser("rx-return");
    const event = await newEvent("E2E Reaction Return", owner.id);
    await page.goto(`/e/${event.slug}`);
    await page.getByRole("link", { name: /^Going/ }).click();
    await expect(page.getByTestId("login-sheet")).toBeVisible();
    await signInLocal(context, test.info(), user);
    await page.reload();
    await expect(page.getByRole("button", { name: /^Going/ })).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => sessionStorage.getItem("techhub:pending-action"))).toBeNull();
  });

  test("a guest follows an organiser after sign-in", async ({ page, context }) => {
    const owner = await newUser("follow-owner");
    const user = await newUser("follow-return");
    const handle = `club_${owner.id.slice(0, 8)}`;
    const [club] = await sql<{ id: string }[]>`
      insert into public.pages (handle, name, type, description, status, created_by, approved_at)
      values (${handle}, 'Follow Club', 'community', 'An approved community page.', 'approved', ${owner.id}, now())
      returning id`;
    try {
      await page.goto(`/p/${handle}`);
      await page.getByRole("link", { name: "Follow", exact: true }).click();
      await expect(page.getByTestId("login-sheet")).toBeVisible();
      await signInLocal(context, test.info(), user);
      await page.reload();
      await expect(page.getByRole("button", { name: "Following", exact: true })).toHaveAttribute("aria-pressed", "true");
      expect(await sql`select 1 from public.page_follows where page_id = ${club.id} and user_id = ${user.id}`).toHaveLength(1);
    } finally {
      await sql`delete from public.pages where id = ${club.id}`;
    }
  });

  test("clicking the same reaction again clears it", async ({ page, context }) => {
    const submitter = await newUser("rx-sub2");
    const user = await newUser("rx-two");
    const event = await newEvent("E2E Clearable Reaction Event", submitter.id);
    await signInLocal(context, test.info(), user);

    await page.goto(`/e/${event.slug}`);
    await page.getByRole("button", { name: /^Going/ }).click();
    await expect(page.getByRole("button", { name: /^Going/ })).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("button", { name: /^Going/ }).click();
    await expect(page.getByRole("button", { name: /^Going/ })).toHaveAttribute("aria-pressed", "false");

    const rows = await sql`select 1 from public.reactions where event_id = ${event.id} and user_id = ${user.id}`;
    expect(rows).toHaveLength(0);
  });

  test("a logged-out visitor is sent to log in instead of reacting", async ({ page }) => {
    const submitter = await newUser("rx-sub3");
    const event = await newEvent("E2E Logged Out Reaction Target", submitter.id);

    await page.goto(`/e/${event.slug}`);
    const link = page.getByRole("link", { name: /^Interested/ });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", `/login?next=%2Fe%2F${event.slug}`);
  });

  test("FR-RX-5: reacting to an event that is no longer open is rejected at the DB", async () => {
    const submitter = await newUser("rx-sub4");
    const user = await newUser("rx-three");
    const event = await newEvent("E2E Ended Event", submitter.id, { endsInPast: true });

    await expect(
      sql.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user.id, role: "authenticated" })}, true)`;
        await tx`insert into public.reactions (event_id, kind) values (${event.id}, 'interested')`;
      }),
    ).rejects.toThrow(/event_not_open/);
  });
});

/**
 * Runs everywhere, including the PR preview in CI (the specs above need local Supabase). Guards
 * against the reaction bar silently disappearing from the event page again (#141 dropped it).
 */
test.describe("event reactions (logged out)", () => {
  test("event page shows Interested and Going, which send a visitor to log in", async ({ page, request }) => {
    const home = await (await request.get("/")).text();
    const slug = home.match(/href="\/e\/([a-z0-9-]+)"/)?.[1];
    test.skip(!slug, "no published events to inspect on this environment");

    await page.goto(`/e/${slug}`);
    for (const name of [/^Interested/, /^Going/]) {
      const link = page.getByRole("link", { name }).first();
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute("href", /^\/login\?next=/);
    }
  });
});
