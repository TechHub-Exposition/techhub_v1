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
 * FR-INST-3, FR-PRO-4, FR-PRO-5, FR-PRO-3: the institution picker in /me and onboarding, the
 * "Other, request it" path and the "Show my institution" switch.
 * LOCAL SUPABASE ONLY: see e2e/local-supabase.ts for how to run it.
 */
test.describe("institution picker", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  const users: LocalUser[] = [];
  test.beforeAll(() => {
    sql = connectLocalDb();
  });
  test.afterAll(async () => {
    if (users.length) await sql`delete from auth.users where id in ${sql(users.map((u) => u.id))}`;
    await sql?.end();
  });

  async function newUser(onboarded = true) {
    const u = await createLocalUser(sql, { prefix: "inst", onboarded });
    users.push(u);
    return u;
  }
  const privateRow = async (id: string) =>
    (
      await sql<{ institution_id: string | null; show_institution: boolean }[]>`
        select institution_id, show_institution from public.profile_private where user_id = ${id}`
    )[0];

  test("pick a listed institution; it shows on the profile only with the switch on", async ({ page, context }) => {
    const user = await newUser();
    const [inst] = await sql<{ id: string; name: string }[]>`
      select id, name from public.institutions where slug = 'university-of-moratuwa'`;
    await signInLocal(context, test.info(), user);

    await page.goto("/me");
    await expect(page.getByLabel("Show my institution")).not.toBeChecked();
    await expect(page.getByLabel("Institution name")).toBeHidden();
    await page.getByLabel("Institution", { exact: true }).selectOption(inst.id);
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByTestId("profile-saved")).toHaveText("Saved.");
    expect(await privateRow(user.id)).toEqual({ institution_id: inst.id, show_institution: false });

    await page.goto(`/u/${user.handle}`);
    await expect(page.getByTestId("profile-institution")).toHaveCount(0);

    await page.goto("/me");
    await expect(page.getByLabel("Institution", { exact: true })).toHaveValue(inst.id);
    await page.getByLabel("Show my institution").check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByTestId("profile-saved")).toHaveText("Saved.");
    expect(await privateRow(user.id)).toEqual({ institution_id: inst.id, show_institution: true });

    await page.goto(`/u/${user.handle}`);
    await expect(page.getByTestId("profile-institution")).toContainText(inst.name);

    // Clearing it (NFR-PRIV-5).
    await page.goto("/me");
    await page.getByLabel("Institution", { exact: true }).selectOption("");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByTestId("profile-saved")).toHaveText("Saved.");
    expect((await privateRow(user.id)).institution_id).toBeNull();
  });

  test("Other, request it: files a request, institution stays empty, 4th in a day fails", async ({
    page,
    context,
  }) => {
    const user = await newUser();
    await signInLocal(context, test.info(), user);
    await page.goto("/me");
    const select = page.getByLabel("Institution", { exact: true });
    await select.selectOption("other");
    const name = page.getByLabel("Institution name");
    await expect(name).toBeVisible();

    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.locator("#institutionRequest-error")).toContainText("2 to 120 characters");

    await name.fill("Horizon Campus");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByTestId("profile-saved")).toHaveText("Saved.");
    const reqs = await sql`select name, status from public.institution_requests where user_id = ${user.id}`;
    expect(reqs).toEqual([{ name: "Horizon Campus", status: "open" }]);
    expect((await privateRow(user.id)).institution_id).toBeNull();

    // Saving the same name again doesn't file a second request.
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByTestId("profile-saved")).toHaveText("Saved.");
    expect((await sql`select 1 from public.institution_requests where user_id = ${user.id}`).length).toBe(1);

    await page.reload();
    await expect(page.getByTestId("institution-pending")).toContainText("Horizon Campus");

    await select.selectOption("other");
    for (const n of ["Second Institute", "Third Institute"]) {
      await name.fill(n);
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.getByTestId("profile-saved")).toHaveText("Saved.");
    }
    await name.fill("Fourth Institute");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.locator("#institutionRequest-error")).toContainText("at most 3 institutions a day");
    expect((await sql`select 1 from public.institution_requests where user_id = ${user.id}`).length).toBe(3);
  });

  test("onboarding: Continue saves the institution, Skip saves nothing but the age", async ({ browser }) => {
    const [inst] = await sql<{ id: string }[]>`select id from public.institutions where slug = 'ucsc'`;

    for (const intent of ["Continue", "Skip for now"] as const) {
      const context = await browser.newContext();
      const page = await context.newPage();
      const user = await newUser(false);
      await signInLocal(context, test.info(), user);
      await page.goto("/me/onboarding?next=/");
      await page.getByLabel("Institution", { exact: true }).selectOption(inst.id);
      await page.getByLabel("I'm 16 or older").check();
      await page.getByRole("button", { name: intent }).click();
      await expect(page).toHaveURL((u) => u.pathname === "/");
      expect((await privateRow(user.id)).institution_id).toBe(intent === "Continue" ? inst.id : null);
      await context.close();
    }
  });
});

/**
 * FR-ADM-10: the admin institution-requests queue and institutions list (add/edit/merge).
 * LOCAL SUPABASE ONLY: see e2e/local-supabase.ts for how to run it.
 */
test.describe("institutions admin", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  const users: LocalUser[] = [];
  const instSlugs: string[] = [];
  test.beforeAll(() => {
    sql = connectLocalDb();
  });
  test.afterAll(async () => {
    if (instSlugs.length) await sql`delete from public.institutions where slug in ${sql(instSlugs)}`;
    if (users.length) await sql`delete from auth.users where id in ${sql(users.map((u) => u.id))}`;
    await sql?.end();
  });

  async function newAdmin() {
    const admin = await createLocalUser(sql, { prefix: "inst-admin" });
    users.push(admin);
    await sql`insert into public.user_roles (user_id, role) values (${admin.id}, 'admin')`;
    return admin;
  }

  test("an admin can accept (auto-creating an institution) and decline requests", async ({ page, context }) => {
    const admin = await newAdmin();
    const alice = await createLocalUser(sql, { prefix: "inst-req" });
    const bob = await createLocalUser(sql, { prefix: "inst-req" });
    users.push(alice, bob);
    const suffix = admin.id.slice(0, 8);
    const [reqAlpha] = await sql<{ id: string }[]>`
      insert into public.institution_requests (user_id, name) values (${alice.id}, ${`E2E Alpha Campus ${suffix}`})
      returning id`;
    await sql`insert into public.institution_requests (user_id, name) values (${bob.id}, ${`E2E Beta Institute ${suffix}`})`;

    await signInLocal(context, test.info(), admin);
    await page.goto("/admin/institutions");
    const alphaRow = page.getByTestId(`request-row-${reqAlpha.id}`);
    await expect(alphaRow).toContainText(`E2E Alpha Campus ${suffix}`);
    await expect(page.getByText(`E2E Beta Institute ${suffix}`)).toBeVisible();

    await alphaRow.getByRole("button", { name: "Accept" }).click();
    await expect(page.getByTestId(`request-row-${reqAlpha.id}`)).toHaveCount(0);
    const [accepted] = await sql<{ status: string; institution_id: string | null }[]>`
      select status, institution_id from public.institution_requests where id = ${reqAlpha.id}`;
    expect(accepted.status).toBe("accepted");
    expect(accepted.institution_id).toBeTruthy();
    const [createdInst] = await sql<{ slug: string }[]>`
      select slug from public.institutions where id = ${accepted.institution_id}`;
    instSlugs.push(createdInst.slug);
    await expect(page.getByTestId(`institution-row-${createdInst.slug}`)).toContainText(
      `E2E Alpha Campus ${suffix}`,
    );

    const betaRequest = await sql<{ id: string }[]>`
      select id from public.institution_requests where user_id = ${bob.id}`;
    const betaRow = page.getByTestId(`request-row-${betaRequest[0].id}`);
    await betaRow.getByRole("button", { name: "Decline" }).click();
    await expect(betaRow).toHaveCount(0);
    const [declined] = await sql<{ status: string }[]>`
      select status from public.institution_requests where user_id = ${bob.id}`;
    expect(declined.status).toBe("declined");
  });

  test("an admin can add, edit and merge institutions", async ({ page, context }) => {
    const admin = await newAdmin();
    await signInLocal(context, test.info(), admin);
    const suffix = admin.id.slice(0, 8);
    const slugA = `e2e-inst-a-${suffix}`;
    const slugB = `e2e-inst-b-${suffix}`;
    instSlugs.push(slugA, slugB);

    await page.goto("/admin/institutions");
    await page.getByPlaceholder("Slug").fill(slugA);
    await page.getByPlaceholder("Name", { exact: true }).fill("E2E Institution A");
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByTestId(`institution-row-${slugA}`)).toContainText("E2E Institution A");

    await page.getByPlaceholder("Slug").fill(slugB);
    await page.getByPlaceholder("Name", { exact: true }).fill("E2E Institution B");
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByTestId(`institution-row-${slugB}`)).toContainText("E2E Institution B");

    const rowA = page.getByTestId(`institution-row-${slugA}`);
    await rowA.getByRole("button", { name: "Edit" }).click();
    await rowA.locator('input[name="name"]').fill("E2E Institution A Renamed");
    await rowA.getByRole("button", { name: "Save" }).click();
    await expect(rowA).toContainText("E2E Institution A Renamed");
    const [row1] = await sql<{ name: string }[]>`select name from public.institutions where slug = ${slugA}`;
    expect(row1.name).toBe("E2E Institution A Renamed");

    await page.getByLabel("Select an institution").selectOption({ label: "E2E Institution A Renamed" });
    await page.getByLabel("Merge into").selectOption({ label: "E2E Institution B" });
    await page.getByRole("button", { name: "Merge" }).click();
    await expect(page.getByTestId(`institution-row-${slugA}`)).toHaveCount(0);
    expect((await sql`select 1 from public.institutions where slug = ${slugA}`).length).toBe(0);
  });
});

/**
 * FR-INST-5: the "From your institution" home feed section and the unseen-count badge.
 * LOCAL SUPABASE ONLY: see e2e/local-supabase.ts for how to run it.
 */
test.describe("institution feed", () => {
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

  test("shows upcoming events from the user's institution and clears the badge once viewed", async ({
    page,
    context,
  }) => {
    const user = await createLocalUser(sql, { prefix: "inst-feed" });
    users.push(user);
    const [inst] = await sql<{ id: string }[]>`select id from public.institutions where slug = 'ucsc'`;
    await sql`update public.profile_private set institution_id = ${inst.id} where user_id = ${user.id}`;
    const suffix = user.id.slice(0, 8);
    const [event] = await sql<{ id: string }[]>`
      insert into public.events (type, topics, title, summary, starts_at, ends_at, mode,
        registration_mode, status, submitted_by, created_by, approved_at, host_institution_id)
      values ('meetups', '{web}', ${`E2E Institution Feed Event ${suffix}`}, 'A summary of this test event.',
        now() + interval '5 days', now() + interval '5 days 2 hours', 'online', 'none', 'approved',
        ${user.id}, ${user.id}, now(), ${inst.id})
      returning id`;
    eventIds.push(event.id);

    await signInLocal(context, test.info(), user);
    // The badge isn't cleared until the feed section itself renders, so check it from a page that
    // doesn't render that section before checking the home page where it does.
    await page.goto("/me");
    await expect(page.getByTestId("institution-badge")).toHaveText("1");

    await page.goto("/");
    await expect(page.getByTestId("institution-feed")).toContainText(`E2E Institution Feed Event ${suffix}`);
    await expect(page.getByTestId("institution-badge")).toHaveCount(0);

    const [row] = await sql<{ institution_seen_at: string | null }[]>`
      select institution_seen_at from public.profile_private where user_id = ${user.id}`;
    expect(row.institution_seen_at).not.toBeNull();
  });
});
