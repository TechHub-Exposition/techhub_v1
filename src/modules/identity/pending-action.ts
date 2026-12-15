/**
 * FR-AUTH-4 / threat model E (P1): the action a logged-out user tried, kept across the OAuth round
 * trip in sessionStorage (same tab, same origin) and handed back once they are logged in.
 *
 * Rules that make a crafted link harmless:
 * - The action is written only by our own UI, when the user presses a button. Nothing here reads
 *   the URL, so `?next=` or any query string cannot create, change or replay an action.
 * - It is handed back only on the page it was created on, once, and within PENDING_TTL_MS.
 * - Only idempotent actions are replayed: a reaction is replayed as "set to X", never "toggle".
 * - A comment is never posted: its draft goes back into the composer and the user presses Send.
 *
 * Pure apart from the Storage passed in, so it is unit-tested without a browser.
 */
import { z } from "zod";
import { postgresId } from "@/lib/postgres-id";

export const PENDING_KEY = "techhub:pending-action";
export const PENDING_TTL_MS = 15 * 60 * 1000;

const pendingActionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("follow"), pageId: postgresId }),
  z.object({
    kind: z.literal("reaction"),
    eventId: postgresId,
    reaction: z.enum(["interested", "going"]),
  }),
  z.object({
    kind: z.literal("comment-draft"),
    eventId: postgresId,
    parentId: z.uuid().nullable(),
    // Mirrors the comments.body CHECK.
    body: z.string().min(1).max(2000),
  }),
]);
export type PendingAction = z.infer<typeof pendingActionSchema>;

const storedSchema = z.object({
  action: pendingActionSchema,
  path: z.string().startsWith("/"),
  createdAt: z.number(),
});

/** What the caller may do with an action it takes back. */
export type PendingReplay =
  | { mode: "replay"; action: Extract<PendingAction, { kind: "reaction" }> }
  | { mode: "follow"; action: Extract<PendingAction, { kind: "follow" }> }
  | { mode: "restore-draft"; action: Extract<PendingAction, { kind: "comment-draft" }> };

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Path without the hash: the OAuth round trip may drop or add one. */
function pagePath(path: string): string {
  const i = path.indexOf("#");
  return i === -1 ? path : path.slice(0, i);
}

export function savePendingAction(storage: StorageLike, action: PendingAction, path: string, now = Date.now()) {
  const parsed = pendingActionSchema.safeParse(action);
  if (!parsed.success) return false;
  try {
    storage.setItem(PENDING_KEY, JSON.stringify({ action: parsed.data, path: pagePath(path), createdAt: now }));
    return true;
  } catch {
    return false; // Storage full or disabled: the user just repeats the action.
  }
}

export function clearPendingAction(storage: StorageLike) {
  try {
    storage.removeItem(PENDING_KEY);
  } catch {
    // ignore
  }
}

/**
 * Returns the stored action for `eventId` on `path`, and removes it. Single use. An action for
 * another event on the same page stays for that event's component (a feed has many cards); one
 * that is malformed, expired or from another page is dropped so it can never fire later.
 */
export function takePendingAction(
  storage: StorageLike,
  path: string,
  eventId: string,
  now = Date.now(),
  kind?: PendingAction["kind"],
): PendingReplay | null {
  let raw: string | null;
  try {
    raw = storage.getItem(PENDING_KEY);
  } catch {
    return null;
  }
  if (raw === null) return null;

  let json: unknown = null;
  try {
    json = JSON.parse(raw);
  } catch {
    // fall through: dropped below
  }
  const stored = storedSchema.safeParse(json);
  if (
    !stored.success ||
    stored.data.path !== pagePath(path) ||
    stored.data.createdAt > now ||
    now - stored.data.createdAt > PENDING_TTL_MS
  ) {
    clearPendingAction(storage);
    return null;
  }
  const { action } = stored.data;
  if (kind && action.kind !== kind) return null;
  const target = action.kind === "follow" ? action.pageId : action.eventId;
  if (target !== eventId) return null;
  clearPendingAction(storage);
  if (action.kind === "follow") return { mode: "follow", action };
  return action.kind === "reaction" ? { mode: "replay", action } : { mode: "restore-draft", action };
}
