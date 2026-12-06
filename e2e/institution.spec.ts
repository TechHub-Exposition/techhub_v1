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
