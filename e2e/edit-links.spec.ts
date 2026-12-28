import type { Browser, TestInfo } from "@playwright/test";
import postgres from "postgres";
import { messages } from "../src/lib/messages/en";
import { expect, test } from "./fixtures";
import {
  connectLocalDb, createLocalUser, localSupabaseEnabled, localSupabaseSkipReason, signInLocal, type LocalUser,
} from "./local-supabase";

/**
 * FR-EVT-10, FR-PAGE-3: "Edit event" on /e/[slug] and "Edit page" on /p/[handle] show only to the
 * people who run them. LOCAL SUPABASE ONLY, see local-supabase.ts.
 */
test.describe("edit links on public pages", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  const users: Record<string, LocalUser> = {};
  const handle = `e2eedit${Date.now().toString(36)}`;
  let pageId = "";
  let event = { id: "", slug: "" };

  test.beforeAll(async () => {
    sql = connectLocalDb();
    for (const name of ["owner", "pageAdmin", "techhubAdmin", "formerAdmin", "member"]) {
      users[name] = await createLocalUser(sql, { prefix: "edit-links" });
    }
    await sql`insert into public.user_roles (user_id, role) values (${users.techhubAdmin.id}, 'admin')`;
    [{ id: pageId }] = await sql<{ id: string }[]>`
      insert into public.pages (handle, name, type, description, status, created_by, approved_at)
      values (${handle}, 'E2E Edit Links', 'university_club', 'A page for the edit links test.', 'approved', ${users.owner.id}, now())
      returning id`;
    await sql`insert into public.page_members (page_id, user_id, role) values (${pageId}, ${users.pageAdmin.id}, 'admin')`;
    // Submitted by someone who has since left the page.
    [event] = await sql<{ id: string; slug: string }[]>`
      insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode,
        status, submitted_by, created_by, approved_at, host_page_id)
      values ('meetups', '{web}', 'E2E Edit Links Meetup', 'An approved event hosted by a page.',
        now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none',
        'approved', ${users.formerAdmin.id}, ${users.formerAdmin.id}, now(), ${pageId})
      returning id, slug`;
  });

  test.afterAll(async () => {
    if (!sql) return;
    if (event.id) await sql`delete from public.events where id = ${event.id}`;
    if (pageId) await sql`delete from public.pages where id = ${pageId}`;
    await sql`delete from auth.users where id in ${sql(Object.values(users).map((u) => u.id))}`;
    await sql.end();
  });

  /** Opens a path as a user (or logged out) and waits until every access check has answered. */
  async function openAs(browser: Browser, info: TestInfo, user: LocalUser | null, path: string) {
    const context = await browser.newContext({ baseURL: info.project.use.baseURL });
    if (user) await signInLocal(context, info, user);
    const page = await context.newPage();
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    return page;
  }

  for (const [name, sees] of [
    ["owner", true], ["pageAdmin", true], ["techhubAdmin", true], ["formerAdmin", false], ["member", false], ["visitor", false],
  ] as const) {
    test(`Edit event is ${sees ? "shown to" : "hidden from"} ${name}`, async ({ browser }, info) => {
      const page = await openAs(browser, info, users[name] ?? null, `/e/${event.slug}`);
      const link = page.getByRole("link", { name: messages.eventDetail.editEvent, exact: true });
      await expect(link).toHaveCount(sees ? 1 : 0);
      if (sees) {
        await link.click();
        await expect(page).toHaveURL((url) => url.pathname === `/me/events/${event.slug}/edit`);
        await expect(page.getByLabel("Summary")).toBeVisible();
      }
      await page.context().close();
    });
  }

  for (const [name, sees] of [
    ["owner", true], ["techhubAdmin", true], ["pageAdmin", false], ["member", false], ["visitor", false],
  ] as const) {
    test(`Edit page is ${sees ? "shown to" : "hidden from"} ${name}`, async ({ browser }, info) => {
      const page = await openAs(browser, info, users[name] ?? null, `/p/${handle}`);
      await expect(page.getByTestId("page-edit-link")).toHaveCount(sees ? 1 : 0);
      await page.context().close();
    });
  }
});
