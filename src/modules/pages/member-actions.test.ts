import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createUserClient: vi.fn() }));

import { revalidatePath } from "next/cache";
import { createUserClient } from "@/lib/supabase/server";
import { messages } from "@/lib/messages/en";
import {
  addPageMemberAction,
  removePageMemberAction,
  startPageTransferAction,
} from "./member-actions";

const PAGE_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";

function mockClient({
  userId = "user-1" as string | null,
  rpcError = null as { message: string } | null,
}) {
  const rpcCalls: { fn: string; args: unknown }[] = [];
  return {
    rpcCalls,
    client: {
      auth: {
        getClaims: async () => ({
          data: userId ? { claims: { sub: userId } } : null,
          error: null,
        }),
      },
      rpc: async (fn: string, args: unknown) => {
        rpcCalls.push({ fn, args });
        return { data: null, error: rpcError };
      },
    },
  };
}

beforeEach(() => {
  vi.mocked(revalidatePath).mockClear();
});

describe("page member actions (FR-PAGE-7)", () => {
  it("validates input and requires authentication", async () => {
    const { client, rpcCalls } = mockClient({ userId: null });
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    expect(await addPageMemberAction({ pageId: "bad", handle: "@bob", role: "admin" })).toMatchObject({ ok: false });
    expect(await addPageMemberAction({ pageId: PAGE_ID, handle: "@bob", role: "admin" })).toMatchObject({ ok: false });
    expect(rpcCalls).toEqual([]);
  });

  it("calls add_page_member RPC and revalidates on success", async () => {
    const { client, rpcCalls } = mockClient({});
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const res = await addPageMemberAction({ pageId: PAGE_ID, handle: "@bob", role: "admin" });
    expect(res).toEqual({ ok: true });
    expect(rpcCalls).toEqual([
      { fn: "add_page_member", args: { p_page_id: PAGE_ID, p_handle: "@bob", p_role: "admin" } },
    ]);
    expect(revalidatePath).toHaveBeenCalledWith("/me/pages/[handle]/members", "page");
  });

  it("maps the daily limit to its own message", async () => {
    const { client } = mockClient({ rpcError: { message: "rate_limited" } });
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const res = await addPageMemberAction({ pageId: PAGE_ID, handle: "@bob", role: "admin" });
    expect(res).toEqual({ ok: false, error: messages.pageMembers.rateLimited });
  });

  it("maps last_owner error on removePageMemberAction", async () => {
    const { client } = mockClient({ rpcError: { message: "last_owner" } });
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const res = await removePageMemberAction({ pageId: PAGE_ID, userId: USER_ID });
    expect(res).toEqual({ ok: false, error: messages.pageMembers.lastOwnerError });
  });

  it("calls start_transfer RPC for two-step page ownership offer", async () => {
    const { client, rpcCalls } = mockClient({});
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const res = await startPageTransferAction({ pageId: PAGE_ID, toHandle: "@carol" });
    expect(res).toEqual({ ok: true });
    expect(rpcCalls).toEqual([
      {
        fn: "start_transfer",
        args: { p_target_type: "page", p_target_id: PAGE_ID, p_to_handle: "@carol" },
      },
    ]);
  });
});
