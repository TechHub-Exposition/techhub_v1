import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { messages } from "../src/lib/messages/en";
import { expect, test } from "./fixtures";
import { connectLocalDb, createLocalUser, localSupabaseEnabled, localSupabaseSkipReason, signInLocal, type LocalUser } from "./local-supabase";

const links = messages.eventLinks;
const detail = messages.eventDetail;

/** FR-SUB-15, FR-EVT-8: the event's website in the organizer form and on the event page. LOCAL SUPABASE ONLY, see local-supabase.ts. */
test.describe("event website", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  let owner: LocalUser;
  let event: { id: string; slug: string };
  test.beforeAll(async () => {
    sql = connectLocalDb();
  });
  test.beforeEach(async () => {
    owner = await createLocalUser(sql, { prefix: "website" });
    // A fresh slug each time: event pages are cached, and these tests edit the row directly.
    [event] = await sql<{ id: string; slug: string }[]>`
      insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode,
        registration_url, status, submitted_by, created_by, approved_at)
      values ('hackathons', '{web}', ${`E2E Website ${randomUUID().slice(0, 8)}`}, 'An approved event used to test the website link.',
        now() + interval '30 days', now() + interval '31 days', 'online', 'url', 'https://forms.example.com/enter',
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

  test("the owner adds a website without typing https://, and reuses it for registration", async ({ page, context }, testInfo) => {
    await signInLocal(context, testInfo, owner);
    await page.goto(`/me/events/${event.slug}/edit`);
    const website = page.getByLabel(links.website, { exact: true });
    await website.fill("hackx.example.com");
    await website.blur();
    await expect(website).toHaveValue("https://hackx.example.com");

    const registration = page.getByLabel(links.registrationUrl, { exact: true });
    await registration.fill("");
    await page.getByRole("button", { name: links.useWebsite }).click();
    await expect(registration).toHaveValue("https://hackx.example.com");

    // Long text stays in view: the box grows instead of cutting it off.
    const description = page.getByLabel(messages.eventEdit.description, { exact: true });
    await description.fill("A line of the description.\n".repeat(14));
    expect(await description.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);

    await page.getByRole("button", { name: messages.eventEdit.save }).click();
    await expect(page.getByText(messages.eventEdit.reReviewNotice)).toBeVisible();
    const [{ social_links }] = await sql<{ social_links: Record<string, string> }[]>`select social_links from public.events where id = ${event.id}`;
    expect(social_links).toEqual({ website: "https://hackx.example.com" });
  });

  test("the event page leads with the website, then registration and social media", async ({ page }) => {
    await sql`update public.events set social_links = ${sql.json({ website: "https://hackx.example.com", linkedin: "https://www.linkedin.com/company/hackx" })}
      where id = ${event.id}`;
    await page.goto(`/e/${event.slug}`);
    const actions = page.locator("#registration").getByRole("link");
    await expect(actions).toHaveCount(3);
    await expect(actions.nth(0)).toHaveAccessibleName(detail.visitLabel("hackx.example.com"));
    await expect(actions.nth(1)).toHaveAccessibleName(detail.registerLabel("forms.example.com"));
    await expect(actions.nth(2)).toHaveAccessibleName(detail.socialLinkAria("LinkedIn"));
  });

  test("registration on the website itself is one button, not two", async ({ page }) => {
    await sql`update public.events set registration_url = 'https://hackx.example.com', social_links = ${sql.json({ website: "https://hackx.example.com" })}
      where id = ${event.id}`;
    await page.goto(`/e/${event.slug}`);
    await expect(page.locator("#registration").getByRole("link")).toHaveCount(1);
    await expect(page.locator("#registration")).toContainText(detail.registerOnWebsiteNote("hackx.example.com"));
  });
});
