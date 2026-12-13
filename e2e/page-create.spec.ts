import postgres from "postgres";
import { expect, test } from "./fixtures";
import { connectLocalDb, createLocalUser, localSupabaseEnabled, localSupabaseSkipReason, signInLocal } from "./local-supabase";

// Smallest possible valid PNG (1x1, red), used as the logo upload fixture.
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

/**
 * FR-PAGE-1, FR-PAGE-2 (#31): page creation at /me/pages, and the resulting pending page is
 * visible to its owner but 404s for anon on /p/[handle]. LOCAL SUPABASE ONLY, see
 * local-supabase.ts. Uses Cloudflare's always-passes Turnstile test site key.
 */
test.describe("page creation", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  test.beforeAll(() => {
    sql = connectLocalDb();
  });
  test.afterAll(async () => {
    await sql?.end();
  });

  test("a signed-in user can create a page, it lands pending, and only the owner can preview it", async (
    { page, context },
    testInfo,
  ) => {
    testInfo.setTimeout(60000);
    const user = await createLocalUser(sql, { prefix: "page-create" });
    const handle = `e2epage${Date.now().toString(36)}`;
    try {
      await signInLocal(context, testInfo, user);
      await page.goto("/me/pages");

      await page.getByLabel("Name").fill("E2E Test Community");
      await page.getByLabel("Handle").fill(handle);
      await page.getByLabel("Type").selectOption("community");
      await page.getByLabel("Short description").fill("A community page created end to end by the Playwright suite.");
      await page.locator('input[type="file"]').setInputFiles({
        name: "logo.png",
        mimeType: "image/png",
        buffer: TINY_PNG,
      });
      await expect(page.getByText("Logo added.")).toBeVisible({ timeout: 10000 });

      const submit = page.getByRole("button", { name: "Create page" });
      await expect(submit).toBeEnabled({ timeout: 15000 });
      await submit.click();

      await expect(page.getByText("Submitted - usually reviewed within 24 hours.")).toBeVisible({ timeout: 10000 });

      const [created] = await sql<{ id: string; status: string; owner: string | null }[]>`
        select p.id, p.status,
          (select m.user_id from public.page_members m where m.page_id = p.id and m.role = 'owner') as owner
        from public.pages p where p.handle = ${handle}`;
      expect(created.status).toBe("pending");
      expect(created.owner).toBe(user.id);

      // The owner can preview their pending page.
      await page.goto(`/me/pages/${handle}`);
      await expect(page.getByText("E2E Test Community")).toBeVisible();
      await expect(page.getByText("This page is awaiting review")).toBeVisible();

      // Anon sees 404 on the public route.
      await page.context().clearCookies();
      const res = await page.goto(`/p/${handle}`);
      expect(res?.status()).toBe(404);
    } finally {
      const cleanup = connectLocalDb();
      await cleanup`delete from public.pages where handle = ${handle}`;
      await cleanup`delete from auth.users where id = ${user.id}`;
      await cleanup.end();
    }
  });
});
