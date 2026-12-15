import { describe, expect, it, vi } from "vitest";
import { createUserClient } from "@/lib/supabase/server";
import { messages } from "@/lib/messages/en";
import { postCommentAction, reportEventAction, setReactionAction } from "./actions";

vi.mock("@/lib/supabase/server", () => ({ createUserClient: vi.fn() }));
const eventId = "00000000-0000-4000-c000-000000000011";

describe("imported events", () => {
  it("passes the authenticated comment and report to the database with the original ID", async () => {
    const db = {
      auth: { getClaims: async () => ({ data: { claims: { sub: "user" } } }) },
      from: vi.fn().mockReturnThis(), insert: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValueOnce({ data: { id: "comment", author_id: "user", deleted_at: null } })
        .mockResolvedValueOnce({ data: null }),
    };
    vi.mocked(createUserClient).mockResolvedValue(db as never);
    expect(await postCommentAction({ eventId, body: "Hello" })).toMatchObject({ ok: true });
    expect(db.insert).toHaveBeenCalledWith({ event_id: eventId, parent_id: null, body: "Hello" });
    expect(await reportEventAction({ eventId, reason: "spam" })).toEqual({ ok: true });
    expect(db.insert).toHaveBeenCalledWith({ target_type: "event", target_id: eventId, reason: "spam", note: null });
  });

  it("still requires authentication", async () => {
    vi.mocked(createUserClient).mockResolvedValue({ auth: { getClaims: async () => ({ data: null }) } } as never);
    const denied = { ok: false, error: messages.errors.authRequired };
    expect(await postCommentAction({ eventId, body: "Hello" })).toEqual(denied);
    expect(await reportEventAction({ eventId, reason: "spam" })).toEqual(denied);
  });

  it("explains when an event ends between page load and a reaction", async () => {
    const db = {
      auth: { getClaims: async () => ({ data: { claims: { sub: "user" } } }) },
      from: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockResolvedValue({ error: { message: "event_not_open" } }),
    };
    vi.mocked(createUserClient).mockResolvedValue(db as never);
    expect(await setReactionAction({ eventId, kind: "going" })).toEqual({ ok: false, error: messages.reactions.closed });
  });
});
