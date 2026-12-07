import { createHmac, randomUUID } from "node:crypto";
import postgres from "postgres";
import type { BrowserContext } from "@playwright/test";
import { expect, test } from "./fixtures";

/**
 * FR-ADM-1, -2, -3 (#35): the /admin route gate and the events approval queue.
 *
 * LOCAL SUPABASE ONLY, same reasoning and setup as e2e/account-deletion.spec.ts - it signs the
 * session cookie itself and grants a role directly in the database. Skipped unless
 * E2E_LOCAL_DB_URL and E2E_LOCAL_JWT_SECRET point at localhost.
 */
const DB_URL = process.env.E2E_LOCAL_DB_URL ?? "";
const JWT_SECRET = process.env.E2E_LOCAL_JWT_SECRET ?? "";
const API_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";

const isLocal = (url: string) => {
  try {
    return ["127.0.0.1", "localhost"].includes(new URL(url).hostname);
  } catch {
    return false;
  }
};
const enabled = !!JWT_SECRET && isLocal(DB_URL) && isLocal(API_URL);

test.describe("admin panel", () => {
  test.skip(!enabled, "Needs local Supabase: set E2E_LOCAL_DB_URL and E2E_LOCAL_JWT_SECRET");

  let sql: postgres.Sql;
  test.beforeAll(() => {
    sql = postgres(DB_URL, { max: 1, onnotice: () => {} });
  });
  test.afterAll(async () => {
    await sql?.end();
  });

  const b64url = (s: string | Buffer) => Buffer.from(s).toString("base64url");

  async function createUser(fullName: string): Promise<{ id: string; email: string; sessionId: string }> {
    const id = randomUUID();
    const email = `adm-${id.slice(0, 8)}@test.local`;
    await sql`
      insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data,
        email_confirmed_at, created_at, updated_at, confirmation_token, recovery_token,
        email_change_token_new, email_change, email_change_token_current, phone_change,
        phone_change_token, reauthentication_token)
      values (${id}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${email},
        ${sql.json({ full_name: fullName })}, ${sql.json({ provider: "google", providers: ["google"] })},
        now(), now(), now(), '', '', '', '', '', '', '', '')`;
    const sessionId = randomUUID();
    await sql`insert into auth.sessions (id, user_id, created_at, updated_at, aal)
              values (${sessionId}, ${id}, now(), now(), 'aal1')`;
    await sql`update public.profiles set onboarded_at = now(), age_confirmed_at = now() where id = ${id}`;
    return { id, email, sessionId };
  }

  async function signIn(context: BrowserContext, user: { id: string; email: string; sessionId: string }) {
    const now = Math.floor(Date.now() / 1000);
    const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const payload = b64url(
      JSON.stringify({
        sub: user.id,
        aud: "authenticated",
        role: "authenticated",
        email: user.email,
        iss: `${API_URL}/auth/v1`,
        iat: now,
        exp: now + 3600,
        session_id: user.sessionId,
        is_anonymous: false,
      }),
    );
    const sig = createHmac("sha256", JWT_SECRET).update(`${header}.${payload}`).digest("base64url");
    const session = {
      access_token: `${header}.${payload}.${sig}`,
      token_type: "bearer",
      expires_in: 3600,
      expires_at: now + 3600,
      refresh_token: "e2e-unused",
      user: { id: user.id, aud: "authenticated", role: "authenticated", email: user.email },
    };
    const ref = new URL(API_URL).hostname.split(".")[0];
    await context.addCookies([
      {
        name: `sb-${ref}-auth-token`,
        value: `base64-${b64url(JSON.stringify(session))}`,
        url: test.info().project.use.baseURL ?? "http://localhost:3000",
      },
    ]);
  }

  test("a non-admin gets a 404 on /admin", async ({ page, context }) => {
    const user = await createUser("Not Admin");
    try {
      await signIn(context, user);
      const response = await page.goto("/admin");
      expect(response?.status()).toBe(404);
    } finally {
      await sql`delete from auth.users where id = ${user.id}`;
    }
  });

  test("an admin sees the queue, with the checklist and a pending event, and can approve it", async ({
    page,
    context,
  }) => {
    const admin = await createUser("Admin Reviewer");
    const submitter = await createUser("Event Submitter");
    await sql`insert into public.user_roles (user_id, role) values (${admin.id}, 'admin')`;
    const [event] = await sql<{ id: string; slug: string }[]>`
      insert into public.events (type, topics, title, summary, starts_at, ends_at, mode,
        registration_mode, status, submitted_by, created_by)
      values ('meetups', '{web}', 'E2E Admin Queue Event', 'An event awaiting approval.',
        now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'pending',
        ${submitter.id}, ${submitter.id})
      returning id, slug`;

    try {
      await signIn(context, admin);
      await page.goto("/admin");
      const card = page.getByTestId("admin-event-card").filter({ hasText: "E2E Admin Queue Event" });
      await expect(card).toBeVisible();
      await expect(card.getByText("Review checklist")).toBeVisible();

      await card.getByRole("button", { name: "Approve" }).click();
      await expect(page.getByText("E2E Admin Queue Event")).toHaveCount(0);

      const [row] = await sql<{ status: string }[]>`select status from public.events where id = ${event.id}`;
      expect(row.status).toBe("approved");
    } finally {
      await sql`delete from public.events where id = ${event.id}`;
      await sql`delete from auth.users where id in (${admin.id}, ${submitter.id})`;
    }
  });

  test("an admin sees a resubmission's field diff and can save an admin note (#96)", async ({ page, context }) => {
    const admin = await createUser("Admin Diff Checker");
    const submitter = await createUser("Event Resubmitter");
    await sql`insert into public.user_roles (user_id, role) values (${admin.id}, 'admin')`;
    const [event] = await sql<{ id: string }[]>`
      insert into public.events (type, topics, title, summary, starts_at, ends_at, mode,
        registration_mode, status, submitted_by, created_by, approved_at)
      values ('meetups', '{web}', 'E2E Diff Event Before', 'An approved event about to be edited.',
        now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'approved',
        ${submitter.id}, ${submitter.id}, now())
      returning id`;
    // As the submitter: a sensitive-field edit on an approved, untrusted event re-pends it and
    // snapshots the "before" (events_b_before_update in 20261201050000_events.sql).
    await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: submitter.id, role: "authenticated" })}, true)`;
      await tx`update public.events set title = 'E2E Diff Event After' where id = ${event.id}`;
    });

    try {
      await signIn(context, admin);
      await page.goto("/admin");
      const card = page.getByTestId("admin-event-card").filter({ hasText: "E2E Diff Event After" });
      await expect(card).toBeVisible();
      await expect(card.getByText("Edited after approval")).toBeVisible();

      await card.getByText("What changed").click();
      await expect(card.getByText("E2E Diff Event Before")).toBeVisible();
      await expect(card.getByText("E2E Diff Event After")).toHaveCount(2); // card heading + diff's "after"
      // Only "title" actually changed; every other column of the full previous row (status,
      // submitted_by, created_at, ...) must be filtered out, not shown as a junk diff row.
      const diffRows = card.locator("dl").last().locator("dt");
      await expect(diffRows).toHaveCount(1);
      await expect(diffRows).toHaveText(["title"]);

      await card.getByText("Admin note (not shown to the submitter)").click();
      const saveButton = card.getByRole("button", { name: "Save note" });
      await card.locator("textarea").fill("Checked the edit, looks fine.");
      await saveButton.click();
      // The button stays disabled while the save is in flight, so waiting for it to re-enable
      // is a real completion signal instead of a race against the Server Action.
      await expect(saveButton).toBeEnabled();

      const [note] = await sql<{ admin_note: string | null }[]>`
        select admin_note from public.event_review where event_id = ${event.id}`;
      expect(note.admin_note).toBe("Checked the edit, looks fine.");

      await page.reload();
      const reloadedCard = page.getByTestId("admin-event-card").filter({ hasText: "E2E Diff Event After" });
      await reloadedCard.getByText("Admin note (not shown to the submitter)").click();
      await expect(reloadedCard.locator("textarea")).toHaveValue("Checked the edit, looks fine.");
    } finally {
      await sql`delete from public.events where id = ${event.id}`;
      await sql`delete from auth.users where id in (${admin.id}, ${submitter.id})`;
    }
  });

  test("the audit log, published-without-review and taxonomy pages render for an admin (FR-ADM-8, -11, -13)", async ({
    page,
    context,
  }) => {
    const admin = await createUser("Admin Pages Checker");
    await sql`insert into public.user_roles (user_id, role) values (${admin.id}, 'admin')`;
    try {
      await signIn(context, admin);

      await page.goto("/admin/audit");
      await expect(page.locator("table")).toBeVisible();
      await expect(page.getByText("user_roles.insert").first()).toBeVisible();

      await page.goto("/admin/unreviewed");
      await expect(page.getByText(/Nothing published without review|published without review/i).first()).toBeVisible();

      await page.goto("/admin/taxonomy");
      await expect(page.getByText("Cities")).toBeVisible();
      await expect(page.getByText("Topics")).toBeVisible();
      await expect(page.getByText("Landing page copy")).toBeVisible();
    } finally {
      await sql`delete from auth.users where id = ${admin.id}`;
    }
  });

  test("an admin can add a city on the taxonomy page (FR-ADM-13)", async ({ page, context }) => {
    const admin = await createUser("Admin Taxonomy Checker");
    await sql`insert into public.user_roles (user_id, role) values (${admin.id}, 'admin')`;
    const citySlug = `e2e-city-${admin.id.slice(0, 8)}`;
    try {
      await signIn(context, admin);
      await page.goto("/admin/taxonomy");
      await page.getByPlaceholder("Slug").first().fill(citySlug);
      await page.getByPlaceholder("Name").first().fill("E2E Test City");
      await page.getByRole("button", { name: "Add" }).first().click();
      await expect(page.getByText("E2E Test City")).toBeVisible();

      const [row] = await sql<{ name: string }[]>`select name from public.cities where slug = ${citySlug}`;
      expect(row?.name).toBe("E2E Test City");
    } finally {
      await sql`delete from public.cities where slug = ${citySlug}`;
      await sql`delete from auth.users where id = ${admin.id}`;
    }
  });

  test("an admin can revert an unreviewed edit from the unreviewed queue (FR-ADM-11)", async ({ page, context }) => {
    const admin = await createUser("Admin Revert Checker");
    const submitter = await createUser("Revert Event Submitter");
    await sql`insert into public.user_roles (user_id, role) values (${admin.id}, 'admin')`;
    const [event] = await sql<{ id: string }[]>`
      insert into public.events (type, topics, title, summary, starts_at, ends_at, mode,
        registration_mode, status, submitted_by, created_by, approved_at)
      values ('meetups', '{web}', 'E2E Revert Target', 'Original summary before the edit.',
        now() + interval '12 days', now() + interval '12 days 2 hours', 'online', 'none', 'approved',
        ${submitter.id}, ${submitter.id}, now())
      returning id`;
    await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: submitter.id, role: "authenticated" })}, true)`;
      await tx`update public.events set summary = 'Edited summary that should be reverted.' where id = ${event.id}`;
    });
    try {
      await signIn(context, admin);
      await page.goto("/admin/unreviewed");
      const card = page.getByTestId("unreviewed-card").filter({ hasText: "E2E Revert Target" });
      await expect(card).toBeVisible();
      await card.getByRole("button", { name: "Revert" }).click();

      await expect(async () => {
        const [row] = await sql<{ summary: string }[]>`select summary from public.events where id = ${event.id}`;
        expect(row.summary).toBe("Original summary before the edit.");
      }).toPass({ timeout: 5000 });
    } finally {
      await sql`delete from public.events where id = ${event.id}`;
      await sql`delete from auth.users where id in (${admin.id}, ${submitter.id})`;
    }
  });

  test("an admin can create an event directly and it's approved immediately (FR-ADM-4, #108)", async ({
    page,
    context,
  }) => {
    const admin = await createUser("Admin Creator");
    await sql`insert into public.user_roles (user_id, role) values (${admin.id}, 'admin')`;
    try {
      await signIn(context, admin);
      await page.goto("/admin/events/new");
      await page.getByRole("button", { name: "Meetup / Talk" }).click();

      await page.getByLabel("Title").fill("E2E Admin-Created Meetup");
      await page.getByLabel("Summary", { exact: true }).fill("An event the admin created directly from /admin.");
      await page.getByLabel("Starts").fill("2026-12-23T18:00");
      await page.getByLabel("Ends").fill("2026-12-23T20:00");
      await page.getByLabel("Format").selectOption("online");
      await page.getByLabel("Registration", { exact: true }).selectOption("none");
      await page.getByRole("checkbox", { name: "AI & Machine Learning" }).check();

      const submit = page.getByRole("button", { name: "Submit event" });
      await expect(submit).toBeEnabled({ timeout: 15000 });
      await submit.click();
      await expect(page.getByText("Published - your event is live.")).toBeVisible({ timeout: 10000 });

      const [event] = await sql<{ status: string; submitted_by: string; auto_approved: boolean }[]>`
        select status, submitted_by, auto_approved from public.events where title = 'E2E Admin-Created Meetup'`;
      expect(event.status).toBe("approved");
      expect(event.submitted_by).toBe(admin.id);
    } finally {
      await sql`delete from public.events where title = 'E2E Admin-Created Meetup'`;
      await sql`delete from auth.users where id = ${admin.id}`;
    }
  });

  test("an admin can edit someone else's approved event by slug and it stays approved (FR-ADM-4, #108)", async ({
    page,
    context,
  }) => {
    const admin = await createUser("Admin Editor Of Others");
    const owner = await createUser("Other Event Owner");
    await sql`insert into public.user_roles (user_id, role) values (${admin.id}, 'admin')`;
    const [event] = await sql<{ id: string; slug: string }[]>`
      insert into public.events (type, topics, title, summary, starts_at, ends_at, mode,
        registration_mode, status, submitted_by, created_by, approved_at)
      values ('meetups', '{web}', 'E2E Admin Edits Others Event', 'An approved event owned by someone else.',
        now() + interval '11 days', now() + interval '11 days 2 hours', 'online', 'none', 'approved',
        ${owner.id}, ${owner.id}, now())
      returning id, slug`;
    try {
      await signIn(context, admin);
      await page.goto("/admin");
      await page.getByLabel("Edit an event").fill(event.slug);
      await page.getByRole("button", { name: "Edit" }).click();
      await expect(page.getByLabel("Title")).toHaveValue("E2E Admin Edits Others Event");

      await page.getByLabel("Title").fill("E2E Admin Edits Others Event, Updated");
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.getByText("Saved.")).toBeVisible();

      const [row] = await sql<{ status: string; title: string }[]>`
        select status, title from public.events where id = ${event.id}`;
      expect(row.status).toBe("approved");
      expect(row.title).toBe("E2E Admin Edits Others Event, Updated");
    } finally {
      await sql`delete from public.events where id = ${event.id}`;
      await sql`delete from auth.users where id in (${admin.id}, ${owner.id})`;
    }
  });
});
