import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createUserClient: vi.fn() }));
vi.mock("@/lib/turnstile", () => ({ verifyTurnstileToken: vi.fn(async () => true) }));

import { revalidatePath } from "next/cache";
import { createUserClient } from "@/lib/supabase/server";
import { messages } from "@/lib/messages/en";
import { createPageAction, updatePageAction } from "./actions";
import type { UpdatePageInput } from "./schemas";

const PAGE_ID = "11111111-1111-4111-8111-111111111111";
const UID = "22222222-2222-4222-8222-222222222222";
const LOGO = `page-logos/${UID}/33333333-3333-4333-8333-333333333333.webp`;
const BANNER = `page-logos/${UID}/44444444-4444-4444-8444-444444444444.webp`;

const input = (over: Partial<UpdatePageInput> = {}): UpdatePageInput => ({
  pageId: PAGE_ID,
  name: "Club One",
  handle: "club_one",
  type: "university_club",
  description: "We run meetups.",
  logo_path: LOGO,
  banner_path: BANNER,
  links: { website: "https://club.example" },
  contact_email: "",
  city: "colombo",
  ...over,
});

function mockClient({
  userId = UID as string | null,
  current = { handle: "club_one", logo_path: LOGO } as { handle: string; logo_path: string | null } | null,
  updated = { handle: "club_one", status: "approved" } as { handle: string; status: string } | null,
  updateError = null as { message: string } | null,
  proposed = null as Record<string, unknown> | null,
} = {}) {
  const updates: unknown[] = [];
  const client = {
    auth: { getClaims: async () => ({ data: userId ? { claims: { sub: userId } } : null, error: null }) },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: table === "page_review" ? { proposed } : current, error: null }),
        }),
      }),
      update: (values: unknown) => {
        updates.push(values);
        return {
          eq: () => ({ select: () => ({ maybeSingle: async () => ({ data: updated, error: updateError }) }) }),
        };
      },
    }),
  };
  return { client, updates };
}

beforeEach(() => {
  vi.mocked(revalidatePath).mockClear();
});

describe("updatePageAction (FR-PAGE-3, FR-PAGE-4)", () => {
  it("rejects invalid input and unauthenticated callers without writing", async () => {
    const { client, updates } = mockClient({ userId: null });
    vi.mocked(createUserClient).mockResolvedValue(client as never);
    expect(await updatePageAction(input({ pageId: "nope" }))).toMatchObject({ ok: false, field: "pageId" });
    expect(await updatePageAction(input({ banner_path: "https://evil.example/x.png" }))).toMatchObject({
      ok: false,
      field: "banner_path",
    });
    expect(await updatePageAction(input())).toEqual({ ok: false, error: messages.errors.authRequired });
    expect(updates).toEqual([]);
  });

  it("never sends status, verified or institution from the client", async () => {
    const { client, updates } = mockClient();
    vi.mocked(createUserClient).mockResolvedValue(client as never);
    const res = await updatePageAction({ ...input(), status: "approved", verified: true } as UpdatePageInput);
    expect(res).toEqual({ ok: true, handle: "club_one", status: "approved", proposalPending: false });
    expect(updates[0]).not.toHaveProperty("status");
    expect(updates[0]).not.toHaveProperty("verified");
    expect(updates[0]).not.toHaveProperty("pageId");
    expect(updates[0]).toMatchObject({ banner_path: BANNER, logo_path: LOGO, contact_email: null });
  });

  it("clears the banner but refuses to clear an existing logo", async () => {
    const { client, updates } = mockClient();
    vi.mocked(createUserClient).mockResolvedValue(client as never);
    expect(await updatePageAction(input({ banner_path: "" }))).toMatchObject({ ok: true });
    expect(updates[0]).toMatchObject({ banner_path: null });
    expect(await updatePageAction(input({ logo_path: "" }))).toEqual({
      ok: false,
      error: messages.pageCreate.logoRequired,
      field: "logo_path",
    });
    expect(updates).toHaveLength(1);
  });

  it("lets a seeded page without a logo stay without one", async () => {
    const { client } = mockClient({ current: { handle: "club_one", logo_path: null } });
    vi.mocked(createUserClient).mockResolvedValue(client as never);
    expect(await updatePageAction(input({ logo_path: "" }))).toMatchObject({ ok: true });
  });

  it("reports a proposal left for review on an approved page (FR-PAGE-3)", async () => {
    const { client } = mockClient({ proposed: { name: "Club Two" } });
    vi.mocked(createUserClient).mockResolvedValue(client as never);
    expect(await updatePageAction(input({ name: "Club Two" }))).toEqual({
      ok: true,
      handle: "club_one",
      status: "approved",
      proposalPending: true,
    });
  });

  it("reports forbidden when RLS hides the row from a non-owner", async () => {
    const { client } = mockClient({ updated: null });
    vi.mocked(createUserClient).mockResolvedValue(client as never);
    expect(await updatePageAction(input())).toEqual({ ok: false, error: messages.errors.forbidden });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("revalidates both the old and new public paths on a handle change", async () => {
    const { client } = mockClient({ updated: { handle: "club_two", status: "pending" } });
    vi.mocked(createUserClient).mockResolvedValue(client as never);
    expect(await updatePageAction(input({ handle: "club_two" }))).toEqual({
      ok: true,
      handle: "club_two",
      status: "pending",
      proposalPending: false,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/p/club_one");
    expect(revalidatePath).toHaveBeenCalledWith("/p/club_two");
    expect(revalidatePath).toHaveBeenCalledWith("/pages");
  });
});

describe("createPageAction with optional admins (FR-PAGE-2, FR-PAGE-7)", () => {
  function createClient(failing: string[] = []) {
    const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
    const client = {
      auth: { getClaims: async () => ({ data: { claims: { sub: UID } }, error: null }) },
      from: () => ({
        insert: () => ({
          select: () => ({ single: async () => ({ data: { id: PAGE_ID, handle: "club_one", status: "pending" }, error: null }) }),
        }),
      }),
      rpc: async (fn: string, args: Record<string, unknown>) => {
        rpcCalls.push({ fn, args });
        return { data: null, error: failing.includes(args.p_handle as string) ? { message: "not_found" } : null };
      },
    };
    return { client, rpcCalls };
  }
  const base = {
    turnstileToken: "t",
    name: "Club One",
    handle: "club_one",
    type: "university_club" as const,
    description: "We run meetups.",
    logo_path: LOGO,
  };

  it("adds each admin once as role admin and reports the ones that failed", async () => {
    const { client, rpcCalls } = createClient(["ghost"]);
    vi.mocked(createUserClient).mockResolvedValue(client as never);
    const res = await createPageAction({ ...base, admins: ["@Ann", "ann", "ghost"] });
    expect(res).toEqual({ ok: true, handle: "club_one", status: "pending", failedAdmins: ["ghost"] });
    expect(rpcCalls).toEqual([
      { fn: "add_page_member", args: { p_page_id: PAGE_ID, p_handle: "ann", p_role: "admin" } },
      { fn: "add_page_member", args: { p_page_id: PAGE_ID, p_handle: "ghost", p_role: "admin" } },
    ]);
  });

  it("rejects bad handles and more than 5 admins before creating anything", async () => {
    const { client, rpcCalls } = createClient();
    vi.mocked(createUserClient).mockResolvedValue(client as never);
    expect(await createPageAction({ ...base, admins: ["no spaces!"] })).toMatchObject({ ok: false, field: "admins" });
    expect(await createPageAction({ ...base, admins: ["aaa", "bbb", "ccc", "ddd", "eee", "fff"] })).toMatchObject({
      ok: false,
      field: "admins",
    });
    expect(rpcCalls).toEqual([]);
  });

  it("works with no admins", async () => {
    const { client, rpcCalls } = createClient();
    vi.mocked(createUserClient).mockResolvedValue(client as never);
    expect(await createPageAction(base)).toMatchObject({ ok: true, failedAdmins: [] });
    expect(rpcCalls).toEqual([]);
  });
});
