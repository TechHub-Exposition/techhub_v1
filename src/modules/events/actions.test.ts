import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createUserClient: vi.fn() }));
vi.mock("@/lib/turnstile", () => ({ verifyTurnstileToken: vi.fn() }));

import { revalidatePath } from "next/cache";
import { createUserClient } from "@/lib/supabase/server";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { cancelEventAction, editEventAction, submitEventAction } from "./actions";

type Row = Record<string, unknown> | null;

/** Minimal Supabase stand-in: each table returns the next queued result for its query. */
function fakeClient(results: Record<string, Row[]>, rpcError: { message: string } | null = null) {
  const calls: { table: string; op: string; payload?: unknown }[] = [];
  const from = (table: string) => {
    let op = "select";
    let payload: unknown;
    const result = () => ({ data: results[table]?.shift() ?? null, error: null });
    const builder = {
      insert: (p: unknown) => ((op = "insert"), (payload = p), builder),
      update: (p: unknown) => ((op = "update"), (payload = p), builder),
      select: () => builder,
      eq: () => builder,
      single: async () => (calls.push({ table, op, payload }), result()),
      maybeSingle: async () => (calls.push({ table, op, payload }), result()),
    };
    return builder;
  };
  const rpc = async (fn: string, args: unknown) => (
    calls.push({ table: fn, op: "rpc", payload: args }), { data: null, error: rpcError }
  );
  return {
    calls,
    client: {
      auth: { getClaims: async () => ({ data: { claims: { sub: "user-1" } }, error: null }) },
      from,
      rpc,
    },
  };
}

const validInput = {
  type: "meetups",
  topics: ["ai"],
  title: "Colombo AI Meetup",
  summary: "An evening of talks on applied AI in Sri Lanka.",
  starts_at: "2026-12-20T18:00:00+05:30",
  ends_at: "2026-12-20T20:00:00+05:30",
  mode: "online" as const,
  registration_mode: "none" as const,
  turnstileToken: "test-token",
};

// Concrete paths only: landing-page route patterns (type "page") are covered in revalidation.test.ts.
const revalidated = () =>
  vi.mocked(revalidatePath).mock.calls.filter((c) => c[1] === undefined).map((c) => c[0]);

beforeEach(() => {
  vi.mocked(revalidatePath).mockClear();
  vi.mocked(verifyTurnstileToken).mockResolvedValue(true);
});

describe("submitEventAction (FR-SUB-4, FR-VER-2)", () => {
  it("rejects a submission with an invalid Turnstile token before touching the database", async () => {
    const { client, calls } = fakeClient({});
    vi.mocked(createUserClient).mockResolvedValue(client as never);
    vi.mocked(verifyTurnstileToken).mockResolvedValue(false);

    const r = await submitEventAction(validInput);

    expect(r).toMatchObject({ ok: false });
    expect(calls).toEqual([]);
  });

  it("revalidates /, the event, host page and submitter profile when auto-published", async () => {
    const { client } = fakeClient({
      events: [{ slug: "ai-2026-12-20", status: "approved", auto_approved: true, host_page_id: "p1", submitted_by: "user-1" }],
      pages: [{ handle: "gdg-colombo" }],
      profiles: [{ handle: "nimali" }],
    });
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const r = await submitEventAction(validInput);

    expect(r).toMatchObject({ ok: true, slug: "ai-2026-12-20", autoApproved: true });
    expect(revalidated()).toEqual(["/", "/e/ai-2026-12-20", "/p/gdg-colombo", "/u/nimali"]);
  });

  it("does not touch the public cache for a pending submission", async () => {
    const { client } = fakeClient({
      events: [{ slug: "ai-2026-12-20", status: "pending", auto_approved: false, host_page_id: null, submitted_by: "user-1" }],
    });
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const r = await submitEventAction(validInput);

    expect(r).toMatchObject({ ok: true, autoApproved: false });
    expect(revalidated()).toEqual([]);
  });

  it("rejects invalid input before reaching the database, naming the field", async () => {
    const { client, calls } = fakeClient({});
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const r = await submitEventAction({ ...validInput, registration_mode: "url", registration_url: "http://x.com" });

    expect(r).toMatchObject({ ok: false, field: "registration_url" });
    expect(calls).toEqual([]);
  });
});

describe("editEventAction (FR-VER-3)", () => {
  const eventId = "11111111-1111-4111-8111-111111111111";

  it("revalidates when an approved event is edited without re-review", async () => {
    const { client } = fakeClient({
      events: [
        { slug: "ai-2026-12-20", status: "approved", host_page_id: null, submitted_by: "user-1" },
        { slug: "ai-2026-12-20", status: "approved", host_page_id: null, submitted_by: "user-1" },
      ],
      profiles: [{ handle: "nimali" }],
    });
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const r = await editEventAction({ eventId, title: "Colombo AI Meetup v2" });

    expect(r).toMatchObject({ ok: true, publishedWithoutReview: true });
    expect(revalidated()).toEqual(["/", "/e/ai-2026-12-20", "/u/nimali"]);
  });

  it("evicts an approved event that went back to review", async () => {
    const { client } = fakeClient({
      events: [
        { slug: "ai-2026-12-20", status: "approved", host_page_id: null, submitted_by: "user-1" },
        { slug: "ai-2026-12-20", status: "pending", host_page_id: null, submitted_by: "user-1" },
      ],
      profiles: [{ handle: "nimali" }],
    });
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const r = await editEventAction({ eventId, registration_url: "https://new.example.com" });

    expect(r).toMatchObject({ ok: true, publishedWithoutReview: false });
    expect(revalidated()).toContain("/e/ai-2026-12-20");
  });

  it("leaves the cache alone when a pending event is edited", async () => {
    const { client } = fakeClient({
      events: [
        { slug: "ai-2026-12-20", status: "pending", host_page_id: null, submitted_by: "user-1" },
        { slug: "ai-2026-12-20", status: "pending", host_page_id: null, submitted_by: "user-1" },
      ],
    });
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    await editEventAction({ eventId, title: "Colombo AI Meetup v2" });

    expect(revalidated()).toEqual([]);
  });
});

describe("cancelEventAction (FR-SUB-9)", () => {
  const eventId = "11111111-1111-4111-8111-111111111111";

  it("revalidates the event's own URL on success", async () => {
    const { client } = fakeClient({
      events: [{ slug: "ai-2026-12-20", host_page_id: "p1", submitted_by: "user-1" }],
      pages: [{ handle: "gdg-colombo" }],
      profiles: [{ handle: "nimali" }],
    });
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const r = await cancelEventAction({ eventId });

    expect(r).toMatchObject({ ok: true });
    expect(revalidated()).toEqual(["/", "/e/ai-2026-12-20", "/p/gdg-colombo", "/u/nimali"]);
  });

  it("maps the RPC's not_cancellable error without touching the cache", async () => {
    const { client } = fakeClient(
      { events: [{ slug: "ai-2026-12-20", host_page_id: null, submitted_by: "user-1" }] },
      { message: "not_cancellable" },
    );
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const r = await cancelEventAction({ eventId });

    expect(r).toMatchObject({ ok: false });
    expect(revalidated()).toEqual([]);
  });

  it("rejects an invalid event id before reaching the database", async () => {
    const { client, calls } = fakeClient({});
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const r = await cancelEventAction({ eventId: "not-a-uuid" });

    expect(r).toMatchObject({ ok: false });
    expect(calls).toEqual([]);
  });
});
