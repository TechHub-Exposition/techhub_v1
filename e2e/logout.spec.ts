import type postgres from "postgres";
import { messages } from "../src/lib/messages/en";
import { expect, test } from "./fixtures";
import {
  connectLocalDb,
  createLocalUser,
  localSupabaseEnabled,
  localSupabaseSkipReason,
  signInLocal,
} from "./local-supabase";

/**
 * FR-AUTH-6: users log out from the avatar menu; logout clears the session cookies.
 * Acceptance: after logout, a login-only route (/submit, /me) asks for login.
 * LOCAL SUPABASE ONLY: see e2e/local-supabase.ts for how to run it.
 */
test.describe("logout from the avatar menu (FR-AUTH-6)", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  test.beforeAll(() => {
    sql = connectLocalDb();
  });
  test.afterAll(async () => {
    await sql?.end();
  });

  test("Sign out clears the session and /submit asks for login", async ({ page, context }) => {
    const user = await createLocalUser(sql, { prefix: "logout" });
    try {
      await signInLocal(context, test.info(), user);
      await page.goto("/");

      const menu = page.getByRole("banner").getByRole("button", { name: new RegExp(`^${messages.auth.accountMenu}`) });
      await menu.click();
      await page.getByRole("button", { name: messages.auth.signOut }).click();
      await page.waitForURL((url) => url.pathname === "/");

      const authCookies = (await context.cookies()).filter((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));
      expect(authCookies).toEqual([]);

      await page.goto("/submit");
      await expect(page).toHaveURL(/\/login\?next=/);
      await page.goto("/me");
      await expect(page).toHaveURL(/\/login\?next=/);
    } finally {
      await sql`delete from auth.users where id = ${user.id}`;
    }
  });
});
