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
});
