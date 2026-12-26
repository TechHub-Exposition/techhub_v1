import postgres from "postgres";
import { messages } from "../src/lib/messages/en";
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
    // FR-ORG-3: events are posted under a page the user manages. Inserted without a JWT, so the
    // pages trigger trusts created_by and makes the user the page's owner.
    const pageHandle = `e2e_${user.id.slice(0, 8)}`;
    await sql`insert into public.pages (handle, name, type, description, status, created_by, approved_at)
      values (${pageHandle}, 'E2E Club', 'university_club', 'A page for the submit test.', 'approved', ${user.id}, now())`;
    try {
      await signInLocal(context, testInfo, user);
      await page.goto(`/submit?page=${pageHandle}`);

      await page.getByRole("button", { name: "Meetup / Talk" }).click();
      for (const name of messages.submit.steps) {
        await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
      }
      await expect(page.getByRole("radio", { name: messages.eventPricing.free })).toBeChecked();
      // The page from ?page= is preselected, and "Just me" is admin-only (FR-ORG-3).
      await expect(page.getByRole("option", { name: "Just me" })).toHaveCount(0);
      await expect(page.getByLabel("Hosted by").locator("option:checked")).toHaveText("E2E Club");

      await page.getByLabel("Title").fill("E2E Submitted Meetup");
      await page.getByLabel("Summary", { exact: true }).fill("A meetup submitted end to end by the Playwright suite.");
      await page.getByLabel("Starts").fill("2026-12-22T18:00");
      await page.getByLabel("Ends").fill("2026-12-22T20:00");
      await page.getByLabel("Format").selectOption("online");
      await page.getByLabel("Registration", { exact: true }).selectOption("url");
      await page.getByLabel("Registration link").fill("https://example.com/registration");
      await page.getByLabel("Registration", { exact: true }).selectOption("none");
      await page.getByRole("checkbox", { name: "AI & Machine Learning" }).check();

      await page.getByText(messages.submit.moreDetails).click();
      await page.getByRole("button", { name: "Add a person" }).click();
      await page.getByLabel("Name").fill("Nimali Perera");
      await page.getByLabel(messages.submit.personConsent).check();

      // The Turnstile widget calls back on its own with the always-passes test site key; wait for
      // the submit button to stop being disabled instead of racing a fixed timeout.
      const submit = page.getByRole("button", { name: "Submit event" });
      await expect(submit).toBeEnabled({ timeout: 15000 });
      await submit.click();

      await expect(page.getByText("Submitted for review")).toBeVisible({ timeout: 10000 });

      await expect(page.getByRole("link", { name: "Preview event" })).toHaveAttribute("href", /^\/me\/events\//);
      const [event] = await sql<{ id: string; status: string; title: string }[]>`
        select id, status, title from public.events where title = 'E2E Submitted Meetup'`;
      expect(event.status).toBe("pending");
      const [hosted] = await sql<{ handle: string }[]>`
        select p.handle from public.events e join public.pages p on p.id = e.host_page_id where e.id = ${event.id}`;
      expect(hosted.handle).toBe(pageHandle);

      const [person] = await sql<{ name: string; role: string }[]>`
        select name, role from public.event_people where event_id = ${event.id}`;
      expect(person).toMatchObject({ name: "Nimali Perera", role: "speaker" });
    } finally {
      // A fresh connection: the Turnstile round trip can leave the long-lived `sql` connection
      // idle long enough that it drops before cleanup runs.
      const cleanup = connectLocalDb();
      await cleanup`delete from public.events where title = 'E2E Submitted Meetup'`;
      await cleanup`delete from public.pages where handle = ${pageHandle}`;
      await cleanup`delete from auth.users where id = ${user.id}`;
      await cleanup.end();
    }
  });

  test("an unfinished event survives a reload and can be discarded (FR-SUB-14)", async ({ page, context }, testInfo) => {
    const user = await createLocalUser(sql, { prefix: "evt-draft" });
    const pageHandle = `e2e_${user.id.slice(0, 8)}`;
    await sql`insert into public.pages (handle, name, type, description, status, created_by, approved_at)
      values (${pageHandle}, 'E2E Draft Club', 'university_club', 'A page for the draft test.', 'approved', ${user.id}, now())`;
    try {
      await signInLocal(context, testInfo, user);
      await page.goto(`/submit?page=${pageHandle}`);
      await page.getByRole("button", { name: "Meetup / Talk" }).click();
      await page.getByLabel("Title").fill("E2E Draft Meetup");
      await page.getByText(messages.submit.moreDetails).click();
      await page.getByRole("button", { name: "Add a person" }).click();
      await page.getByLabel("Name").fill("Nimali Perera");

      await page.reload();
      await expect(page.getByText(messages.submit.draftHeading)).toBeVisible();
      await page.getByRole("button", { name: messages.submit.draftContinue }).click();
      await expect(page.getByLabel("Title", { exact: true })).toHaveValue("E2E Draft Meetup");
      await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Nimali Perera");

      await page.reload();
      await page.getByRole("button", { name: messages.submit.draftDiscard }).click();
      await expect(page.getByText(messages.submit.draftHeading)).toHaveCount(0);
      await page.reload();
      await expect(page.getByRole("button", { name: "Meetup / Talk" })).toBeVisible();
      await expect(page.getByText(messages.submit.draftHeading)).toHaveCount(0);
    } finally {
      await sql`delete from public.pages where handle = ${pageHandle}`;
      await sql`delete from auth.users where id = ${user.id}`;
    }
  });

  test("an approved organiser goes to page creation, then sees page review progress", async ({ page, context }, testInfo) => {
    const user = await createLocalUser(sql, { prefix: "evt-organiser" });
    const handle = `e2e_${user.id.slice(0, 8)}`;
    try {
      await sql`insert into public.user_roles (user_id, role) values (${user.id}, 'organiser')`;
      await signInLocal(context, testInfo, user);
      await page.goto("/submit");
      const notice = page.getByTestId("publishing-notice");
      await expect(notice.getByRole("link", { name: messages.organiser.createPageCta })).toHaveAttribute("href", "/me/pages");
      await sql`insert into public.pages (handle, name, type, description, status, created_by)
        values (${handle}, 'Review Club', 'community', 'A page waiting for review.', 'pending', ${user.id})`;
      await page.reload();
      await expect(notice).toContainText(messages.organiser.pageStep.pending.title);
      await expect(notice.locator('[aria-current="step"]')).toContainText(messages.organiser.stages[2]);
      await expect(notice.getByRole("link")).toHaveAttribute("href", "/me/pages");
    } finally {
      await sql`delete from public.pages where handle = ${handle}`;
      await sql`delete from auth.users where id = ${user.id}`;
    }
  });

  test("an account with no page and no organiser role sees a notice instead of the form", async ({ page, context }, testInfo) => {
    const user = await createLocalUser(sql, { prefix: "evt-notice" });
    try {
      await signInLocal(context, testInfo, user);
      await page.goto("/submit");
      await expect(page.getByTestId("publishing-notice")).toBeVisible();
      await expect(page.getByRole("link", { name: messages.organiser.requestCta })).toHaveAttribute("href", "/me/organiser");
      await expect(page.getByRole("button", { name: "Meetup / Talk" })).toHaveCount(0);

      await page.goto("/me/pages");
      await expect(page.getByTestId("publishing-notice")).toBeVisible();
      await expect(page.getByLabel(messages.pageCreate.handle)).toHaveCount(0);
    } finally {
      await sql`delete from auth.users where id = ${user.id}`;
    }
  });
});
