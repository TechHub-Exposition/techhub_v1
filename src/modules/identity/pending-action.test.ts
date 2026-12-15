import { beforeEach, describe, expect, it } from "vitest";
import {
  PENDING_KEY,
  PENDING_TTL_MS,
  savePendingAction,
  takePendingAction,
  type PendingAction,
} from "./pending-action";

class MemoryStorage {
  map = new Map<string, string>();
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

const EVENT = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const going: PendingAction = { kind: "reaction", eventId: EVENT, reaction: "going" };
const draft: PendingAction = { kind: "comment-draft", eventId: EVENT, parentId: null, body: "See you there" };

describe("pending action (FR-AUTH-4)", () => {
  let s: MemoryStorage;
  beforeEach(() => {
    s = new MemoryStorage();
  });

  it("resumes a seeded organiser follow from home only once", () => {
    const pageId = "00000000-0000-4000-c000-000000000011";
    const action = { kind: "follow", pageId } as const;
    expect(savePendingAction(s, action, "/", 1000)).toBe(true);
    expect(takePendingAction(s, "/", pageId, 2000, "follow")).toEqual({ mode: "follow", action });
    expect(takePendingAction(s, "/", pageId, 2000, "follow")).toBeNull();
  });

  it("preserves a reaction for a seeded event across login", () => {
    const eventId = "00000000-0000-4000-c000-000000000011";
    const action = { ...going, eventId };
    expect(savePendingAction(s, action, "/", 1000)).toBe(true);
    expect(takePendingAction(s, "/", eventId, 2000, "reaction")).toEqual({ mode: "replay", action });
  });

  it("restores a draft for an imported event without posting it", () => {
    const eventId = "00000000-0000-4000-c000-000000000011";
    const action = { ...draft, eventId };
    expect(savePendingAction(s, action, "/e/demo", 1000)).toBe(true);
    expect(takePendingAction(s, "/e/demo", eventId, 2000, "comment-draft"))
      .toEqual({ mode: "restore-draft", action });
  });

  it("replays a reaction once, on the page it came from", () => {
    savePendingAction(s, going, "/e/meetup#comments", 1000);
    expect(takePendingAction(s, "/e/meetup", EVENT, 2000)).toEqual({ mode: "replay", action: going });
    expect(takePendingAction(s, "/e/meetup", EVENT, 2000)).toBeNull();
  });

  it("never replays a comment: it only restores the draft", () => {
    savePendingAction(s, draft, "/e/meetup", 1000);
    expect(takePendingAction(s, "/e/meetup", EVENT, 2000)).toEqual({ mode: "restore-draft", action: draft });
  });

  it("keeps drafts for the composer and follows only the requested page once", () => {
    savePendingAction(s, draft, "/e/meetup", 1000);
    expect(takePendingAction(s, "/e/meetup", EVENT, 2000, "reaction")).toBeNull();
    expect(takePendingAction(s, "/e/meetup", EVENT, 2000, "comment-draft")?.mode).toBe("restore-draft");
    const action = { kind: "follow", pageId: EVENT } as const;
    savePendingAction(s, action, "/pages", 1000);
    expect(takePendingAction(s, "/pages", OTHER, 2000, "follow")).toBeNull();
    expect(takePendingAction(s, "/pages", EVENT, 2000, "follow")).toEqual({ mode: "follow", action });
    expect(takePendingAction(s, "/pages", EVENT, 2000, "follow")).toBeNull();
  });

  it("drops an action from another page or after the TTL", () => {
    savePendingAction(s, going, "/e/meetup", 1000);
    expect(takePendingAction(s, "/e/other", EVENT, 2000)).toBeNull();
    expect(s.getItem(PENDING_KEY)).toBeNull();

    savePendingAction(s, going, "/e/meetup", 1000);
    expect(takePendingAction(s, "/e/meetup", EVENT, 1000 + PENDING_TTL_MS + 1)).toBeNull();
    expect(s.getItem(PENDING_KEY)).toBeNull();
  });

  it("leaves another event's action on the same page for that event", () => {
    savePendingAction(s, going, "/", 1000);
    expect(takePendingAction(s, "/", OTHER, 2000)).toBeNull();
    expect(takePendingAction(s, "/", EVENT, 2000)?.mode).toBe("replay");
  });

  it("ignores tampered or malformed storage, including a comment dressed as a reaction", () => {
    for (const raw of [
      "not json",
      JSON.stringify({ action: { kind: "comment", eventId: EVENT, body: "spam" }, path: "/", createdAt: 1000 }),
      JSON.stringify({ action: { kind: "reaction", eventId: EVENT, reaction: "toggle" }, path: "/", createdAt: 1000 }),
      JSON.stringify({ action: going, path: "https://evil.example/", createdAt: 1000 }),
      JSON.stringify({ action: going, path: "/", createdAt: 5000 }), // from the future
    ]) {
      s.setItem(PENDING_KEY, raw);
      expect(takePendingAction(s, "/", EVENT, 2000)).toBeNull();
      expect(s.getItem(PENDING_KEY)).toBeNull();
    }
  });

  it("refuses to store an invalid action", () => {
    expect(savePendingAction(s, { ...draft, body: "" }, "/")).toBe(false);
    expect(savePendingAction(s, { ...going, eventId: "not-a-uuid" }, "/")).toBe(false);
    expect(s.getItem(PENDING_KEY)).toBeNull();
  });
});
