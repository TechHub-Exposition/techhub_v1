import { createHmac, randomUUID } from "node:crypto";
import postgres from "postgres";
import type { BrowserContext } from "@playwright/test";
import { expect, test } from "./fixtures";

/**
 * FR-LEGAL-3 (#75): delete the account from /me, including the owns_page refusal (FR-PAGE-4).
 *
 * LOCAL SUPABASE ONLY. It creates and deletes real users, so it needs direct database access and
 * the JWT secret, and refuses to run unless both point at localhost. In CI (the PR preview runs
 * against the shared dev project) it is skipped. To run it:
 *
 *   make db-start && make db-reset        # .env.local points the app at local Supabase
 *   E2E_LOCAL_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
 *   E2E_LOCAL_JWT_SECRET=<JWT_SECRET from `supabase status -o env`> \
 *   make test-e2e
 *
 * Email login is off (FR-AUTH-1), so the test signs in by writing the @supabase/ssr session
 * cookie itself, holding an HS256 access token signed with the local JWT secret.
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

test.describe("account deletion", () => {
  test.skip(!enabled, "Needs local Supabase: set E2E_LOCAL_DB_URL and E2E_LOCAL_JWT_SECRET");

  let sql: postgres.Sql;
  test.beforeAll(() => {
    sql = postgres(DB_URL, { max: 1, onnotice: () => {} });
  });
  test.afterAll(async () => {
    await sql?.end();
  });

  const b64url = (s: string | Buffer) => Buffer.from(s).toString("base64url");

  /** A fresh, onboarded user (so /me doesn't bounce to onboarding). */
  async function createUser(): Promise<{ id: string; handle: string; email: string; sessionId: string }> {
    const id = randomUUID();
    const email = `del-${id.slice(0, 8)}@test.local`;
    // GoTrue's /user endpoint 500s on NULL token columns, so set them to ''.
    await sql`
      insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data,
        email_confirmed_at, created_at, updated_at, confirmation_token, recovery_token,
        email_change_token_new, email_change, email_change_token_current, phone_change,
        phone_change_token, reauthentication_token)
      values (${id}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${email},
        ${sql.json({ full_name: "Delete Me" })}, ${sql.json({ provider: "google", providers: ["google"] })},
        now(), now(), now(), '', '', '', '', '', '', '', '')`;
    // GoTrue checks the JWT's session_id claim against auth.sessions.
    const sessionId = randomUUID();
    await sql`insert into auth.sessions (id, user_id, created_at, updated_at, aal)
              values (${sessionId}, ${id}, now(), now(), 'aal1')`;
    await sql`update public.profiles set onboarded_at = now(), age_confirmed_at = now() where id = ${id}`;
    const [{ handle }] = await sql<{ handle: string }[]>`select handle from public.profiles where id = ${id}`;
    return { id, handle, email, sessionId };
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

  test("deletes the account, signs out, and the user's comments show as Deleted user", async ({ page, context }) => {
    const user = await createUser();
    const [event] = await sql<{ id: string }[]>`
      select id from public.events
      where status = 'approved' and cancelled_at is null and ends_at > now() limit 1`;
    test.skip(!event, "Seed has no open approved event to comment on");
    const body = `Comment before deleting ${user.id}`;
    // Comment as the user (the insert trigger takes the author from the JWT claims).
    await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user.id, role: "authenticated" })}, true)`;
      await tx`insert into public.comments (event_id, body) values (${event.id}, ${body})`;
    });

    await signIn(context, user);
    await page.goto("/me");
    await page.getByTestId("delete-account-link").click();
    await expect(page).toHaveURL(/\/me\/delete$/);
    await expect(page.getByTestId("owns-pages")).toHaveCount(0);

    // Wrong confirmation: nothing happens.
    await page.getByLabel(/Type your handle/).fill("not-my-handle");
    await page.getByRole("button", { name: "Delete my account" }).click();
    await expect(page.locator("#confirm-error")).toHaveText("That doesn't match your handle.");
    expect((await sql`select 1 from auth.users where id = ${user.id}`).length).toBe(1);

    await page.getByLabel(/Type your handle/).fill(`@${user.handle}`);
    await page.getByRole("button", { name: "Delete my account" }).click();
    await expect(page).toHaveURL(/\/account-deleted$/);
    await expect(page.getByTestId("account-deleted")).toBeVisible();

    expect((await sql`select 1 from auth.users where id = ${user.id}`).length).toBe(0);
    expect((await sql`select 1 from public.profiles where id = ${user.id}`).length).toBe(0);
    // Signed out: the session cookie is gone, so /me goes to login.
    await page.goto("/me");
    await expect(page).toHaveURL(/\/login\?next=\/me$/);

    const rows = await sql<{ author_deleted: boolean; author_handle: string | null }[]>`
      select author_deleted, author_handle from public.list_comments(${event.id})
      where body = ${body}`;
    expect(rows).toEqual([{ author_deleted: true, author_handle: null }]);
  });

  test("a page owner is told to transfer the page first, and the account stays", async ({ page, context }) => {
    const user = await createUser();
    await signIn(context, user);
    await page.goto("/me/delete");
    await expect(page.getByTestId("owns-pages")).toHaveCount(0);

    // The user gets a page after the screen loaded: the database refuses (P0001 owns_page).
    const pageHandle = `del_${user.id.slice(0, 8)}`;
    await sql`
      insert into public.pages (handle, name, type, description, status, owner_id, created_by)
      values (${pageHandle}, 'Owned Page', 'community', 'A test page for the delete flow.', 'approved',
        ${user.id}, ${user.id})`;
    try {
      await page.getByLabel(/Type your handle/).fill(user.handle);
      await page.getByRole("button", { name: "Delete my account" }).click();
      await expect(page.locator("#confirm-error")).toContainText("You still own a page");
      expect((await sql`select 1 from auth.users where id = ${user.id}`).length).toBe(1);

      // On a fresh load the page is listed and the button is disabled.
      await page.reload();
      await expect(page.getByTestId("owns-pages")).toContainText("Owned Page");
      await expect(page.getByRole("button", { name: "Delete my account" })).toBeDisabled();
    } finally {
      await sql`delete from public.pages where handle = ${pageHandle}`;
      await sql`delete from auth.users where id = ${user.id}`;
    }
  });
});
