import { createHmac, randomUUID } from "node:crypto";
import postgres from "postgres";
import type { BrowserContext, TestInfo } from "@playwright/test";

/**
 * Helpers for e2e tests that need a signed-in user. LOCAL SUPABASE ONLY: they create real users,
 * so they need direct database access and the JWT secret, and refuse to run unless both point at
 * localhost. In CI (the PR preview runs against the shared dev project) those tests are skipped.
 *
 *   make db-start && make db-reset        # .env.local points the app at local Supabase
 *   E2E_LOCAL_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
 *   E2E_LOCAL_JWT_SECRET=<JWT_SECRET from `supabase status -o env`> \
 *   make test-e2e
 *
 * Email login is off (FR-AUTH-1), so signIn writes the @supabase/ssr session cookie itself,
 * holding an HS256 access token signed with the local JWT secret.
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
export const localSupabaseEnabled = !!JWT_SECRET && isLocal(DB_URL) && isLocal(API_URL);
export const localSupabaseSkipReason = "Needs local Supabase: set E2E_LOCAL_DB_URL and E2E_LOCAL_JWT_SECRET";

export type LocalUser = { id: string; handle: string; email: string; sessionId: string };

export function connectLocalDb(): postgres.Sql {
  return postgres(DB_URL, { max: 1, onnotice: () => {} });
}

const b64url = (s: string | Buffer) => Buffer.from(s).toString("base64url");

/** A fresh user with a GoTrue session row. Onboarded unless `onboarded: false`. */
export async function createLocalUser(
  sql: postgres.Sql,
  { prefix = "e2e", onboarded = true }: { prefix?: string; onboarded?: boolean } = {},
): Promise<LocalUser> {
  const id = randomUUID();
  const email = `${prefix}-${id.slice(0, 8)}@test.local`;
  // GoTrue's /user endpoint 500s on NULL token columns, so set them to ''.
  await sql`
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data,
      email_confirmed_at, created_at, updated_at, confirmation_token, recovery_token,
      email_change_token_new, email_change, email_change_token_current, phone_change,
      phone_change_token, reauthentication_token)
    values (${id}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${email},
      ${sql.json({ full_name: "E2E User" })}, ${sql.json({ provider: "google", providers: ["google"] })},
      now(), now(), now(), '', '', '', '', '', '', '', '')`;
  // GoTrue checks the JWT's session_id claim against auth.sessions.
  const sessionId = randomUUID();
  await sql`insert into auth.sessions (id, user_id, created_at, updated_at, aal)
            values (${sessionId}, ${id}, now(), now(), 'aal1')`;
  if (onboarded) {
    await sql`update public.profiles set onboarded_at = now(), age_confirmed_at = now() where id = ${id}`;
  }
  const [{ handle }] = await sql<{ handle: string }[]>`select handle from public.profiles where id = ${id}`;
  return { id, handle, email, sessionId };
}

export async function signInLocal(context: BrowserContext, info: TestInfo, user: LocalUser) {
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
      url: info.project.use.baseURL ?? "http://localhost:3000",
    },
  ]);
}
