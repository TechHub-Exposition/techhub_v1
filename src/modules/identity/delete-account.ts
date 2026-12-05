/** FR-LEGAL-3: pure helpers for the delete-account flow. No server or client imports, so tests use them. */
import { messages } from "@/lib/messages/en";

const d = messages.deleteAccount;

/** Where the user lands after deleting. Static page: no session, no user data. */
export const ACCOUNT_DELETED_PATH = "/account-deleted";

/**
 * The typed confirmation must name the account's own handle. Forgiving about case, surrounding
 * spaces and a leading "@", since those can't name a different account.
 */
export function confirmationMatches(typed: unknown, handle: string): boolean {
  if (typeof typed !== "string") return false;
  const t = typed.trim().replace(/^@/, "").toLowerCase();
  return t.length > 0 && t === handle.toLowerCase();
}

/**
 * Maps a delete_my_account() error to a user-facing message (UI-4). P0001 'owns_page' is the one
 * expected refusal (FR-PAGE-4); anything else is generic, so raw database text never reaches the UI.
 */
export function deleteAccountErrorMessage(err: { code?: string; message?: string }): string {
  if (err.code === "P0001" && err.message === "owns_page") return d.ownsPage;
  if (err.code === "42501") return messages.errors.authRequired;
  return messages.errors.generic;
}
