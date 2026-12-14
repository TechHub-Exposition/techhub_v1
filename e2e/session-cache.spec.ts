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
 * SEC-14 (#81): cached public pages (/, /e/[slug]) must never leak a logged-in admin's session,
 * handle, avatar, or admin controls to a subsequent logged-out visitor.
 * LOCAL SUPABASE ONLY: see e2e/local-supabase.ts for how to run it.
 *
 * Run it against a production build, ideally `make preview` (OpenNext in workerd) with
 * E2E_BASE_URL pointing at it. `next dev` has no ISR / full-route cache, so there it passes
 * whether or not a leak exists.
 */
test.describe("session cache safety (SEC-14)", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  test.beforeAll(() => {
    sql = connectLocalDb();
  });
  test.afterAll(async () => {
    await sql?.end();
  });

  test("cached public pages never expose admin session UI to logged-out visitors", async ({
    page,
    context,
    browser,
  }) => {
    const admin = await createLocalUser(sql, { prefix: "sec14adm" });
    await sql`insert into public.user_roles (user_id, role) values (${admin.id}, 'admin')`;

    const [event] = await sql<{ slug: string }[]>`
      select slug from public.events
      where status = 'approved' and cancelled_at is null and ends_at > now()
      limit 1`;
    test.skip(!event, "Seed has no open approved event");

    try {
      await signInLocal(context, test.info(), admin);

      // 1. Logged-in admin visits /, /e/<slug>, and /me/submissions.
      await page.goto("/");
      await expect(page.getByRole("banner").getByRole("button", { name: new RegExp(`^${messages.auth.accountMenu}`) })).toBeVisible();

      await page.goto(`/e/${event.slug}`);
      await expect(page.getByRole("banner").getByRole("button", { name: new RegExp(`^${messages.auth.accountMenu}`) })).toBeVisible();

      // Prove the admin state is real, so the "no admin controls" checks below can fail.
      await page.goto("/me");
      await expect(page.getByTestId("admin-link")).toBeVisible();

      await page.goto("/me/submissions");
      await expect(page).toHaveURL(/\/me\/submissions$/);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByRole("banner").getByRole("button", { name: new RegExp(`^${messages.auth.accountMenu}`) })).toBeVisible();

      // 2. Fresh logged-out browser context visits the same public routes.
      const anonContext = await browser.newContext();
      try {
        const anonPage = await anonContext.newPage();

        for (const path of ["/", `/e/${event.slug}`]) {
          const response = await anonPage.goto(path);
          expect(response, `Response for ${path}`).not.toBeNull();
          const ssrHtml = await response!.text();

          expect(ssrHtml).not.toContain(admin.handle);
          expect(ssrHtml).not.toContain(admin.email);
          expect(ssrHtml).not.toContain("E2E User");
          expect(ssrHtml).not.toContain('href="/admin');

          // The RSC payload is cached alongside the HTML and is what client navigations load.
          const rsc = await anonContext.request.get(path, {
            headers: { RSC: "1" },
          });
          expect(rsc.ok(), `RSC response for ${path}`).toBe(true);
          const rscBody = await rsc.text();
          expect(rscBody).not.toContain(admin.handle);
          expect(rscBody).not.toContain(admin.email);
          expect(rscBody).not.toContain("E2E User");

          // Wait for client auth hydration to settle on the logged-out "Log in" control.
          await expect(
            anonPage
              .locator("header")
              .getByRole("link", { name: messages.auth.signIn, exact: true }),
          ).toBeVisible();
          await expect(anonPage.locator("header a[href='/me']")).toHaveCount(0);
          // The wordmark is the only image allowed in the header for a logged-out visitor (no avatar).
          await expect(anonPage.locator("header img:not(.app-brand-logo, .app-topbar-logo)")).toHaveCount(0);
          await expect(anonPage.locator("a[href^='/admin']")).toHaveCount(0);

          const bodyText = await anonPage.locator("body").innerText();
          expect(bodyText).not.toContain(admin.handle);
          expect(bodyText).not.toContain(admin.email);
          expect(bodyText).not.toContain("E2E User");
        }
      } finally {
        await anonContext.close();
      }
    } finally {
      await sql`delete from auth.users where id = ${admin.id}`;
    }
  });
});
