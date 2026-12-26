import { notFound } from "next/navigation";
import { connection } from "next/server";

/**
 * SEC-9: unknown URLs under /me, /submit, /admin and /auth. Without a matching route Next serves the
 * prerendered 404, whose scripts carry no nonce, so the session routes' CSP would block all of them.
 * Rendering per request gives them one.
 */
export async function missingSessionPage(): Promise<never> {
  await connection();
  notFound();
}
