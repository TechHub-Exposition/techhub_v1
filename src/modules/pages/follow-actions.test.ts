import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createUserClient: vi.fn() }));

import { createUserClient } from "@/lib/supabase/server";
import { followPageAction, getMyFollowAction, unfollowPageAction } from "./follow-actions";

const PAGE_ID = "11111111-1111-4111-8111-111111111111";

function mockClient({
  userId = "user-1" as string | null,
  selectData = null as { page_id: string } | null,
  insertError = null as { code?: string; message: string } | null,
  deleteError = null as { message: string } | null,
}) {
  const calls: { op: string; payload?: unknown }[] = [];
  const from = () => {
    let op = "select";
    const builder = {
      select: () => builder,
      insert: (p: unknown) => {
        op = "insert";
        calls.push({ op, payload: p });
        return Promise.resolve({ error: insertError });
      },
      delete: () => {
        op = "delete";
        return builder;
      },
      eq: () => builder,
      maybeSingle: async () => {
        calls.push({ op });
        return { data: selectData, error: null };
      },
      then: (resolve: (v: { error: { message: string } | null }) => void) => {
        calls.push({ op });
        resolve({ error: deleteError });
      },
    };
    return builder;
  };
  return {
    calls,
    client: {
      auth: {
        getClaims: async () => ({
          data: userId ? { claims: { sub: userId } } : null,
          error: null,
        }),
      },
      from,
    },
  };
}

describe("page follow actions (FR-PAGE-9)", () => {
  it("rejects invalid page UUID before touching the database", async () => {
    const { client, calls } = mockClient({});
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    expect(await followPageAction({ pageId: "bad-id" })).toMatchObject({ ok: false });
    expect(await unfollowPageAction({ pageId: "bad-id" })).toMatchObject({ ok: false });
    expect(calls).toEqual([]);
  });

  it("accepts seeded PostgreSQL page IDs", async () => {
    const { client, calls } = mockClient({});
    vi.mocked(createUserClient).mockResolvedValue(client as never);
    const pageId = "00000000-0000-4000-c000-000000000011";
    expect(await followPageAction({ pageId })).toEqual({ ok: true, following: true });
    expect(calls).toContainEqual({ op: "insert", payload: { page_id: pageId } });
  });

  it("requires authentication to follow or unfollow", async () => {
    const { client } = mockClient({ userId: null });
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    expect(await followPageAction({ pageId: PAGE_ID })).toMatchObject({ ok: false });
    expect(await unfollowPageAction({ pageId: PAGE_ID })).toMatchObject({ ok: false });
    expect(await getMyFollowAction({ pageId: PAGE_ID })).toEqual({ ok: true, following: false });
  });

  it("inserts follow row and treats duplicate 23505 as idempotent success", async () => {
    const { client, calls } = mockClient({ insertError: { code: "23505", message: "duplicate" } });
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const res = await followPageAction({ pageId: PAGE_ID });
    expect(res).toEqual({ ok: true, following: true });
    expect(calls).toContainEqual({ op: "insert", payload: { page_id: PAGE_ID } });
  });

  it("deletes follow row on unfollow", async () => {
    const { client, calls } = mockClient({});
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const res = await unfollowPageAction({ pageId: PAGE_ID });
    expect(res).toEqual({ ok: true, following: false });
    expect(calls).toContainEqual({ op: "delete" });
  });
});
