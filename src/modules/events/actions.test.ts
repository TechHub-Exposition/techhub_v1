import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createUserClient: vi.fn() }));
vi.mock("@/lib/turnstile", () => ({ verifyTurnstileToken: vi.fn() }));

import { revalidatePath } from "next/cache";
import { createUserClient } from "@/lib/supabase/server";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { cancelEventAction, editEventAction, submitEventAction } from "./actions";

type Row = Record<string, unknown> | Record<string, unknown>[] | null;

/** Minimal Supabase stand-in: each table returns the next queued result for its query. */
function fakeClient(
  results: Record<string, Row[]>,
  rpcError: { message: string } | null = null,
  tableErrors: Record<string, { message: string }> = {},
) {
  const calls: { table: string; op: string; payload?: unknown }[] = [];
  const from = (table: string) => {
    let op = "select";
    let payload: unknown;
    const result = () =>
      tableErrors[table]
        ? { data: null, error: tableErrors[table] }
        : { data: results[table]?.shift() ?? null, error: null };
    const builder = {
      insert: (p: unknown) => ((op = "insert"), (payload = p), builder),
      update: (p: unknown) => ((op = "update"), (payload = p), builder),
      delete: () => ((op = "delete"), builder),
      select: () => builder,
      eq: () => builder,
      in: () => builder,
      single: async () => (calls.push({ table, op, payload }), result()),
      maybeSingle: async () => (calls.push({ table, op, payload }), result()),
      // Lets `await supabase.from(t).insert(rows)` resolve directly, with no `.select()` chained
      // after it - the shape writeSections() in actions.ts uses.
      then: (resolve: (v: ReturnType<typeof result>) => void) => {
        calls.push({ table, op, payload });
        resolve(result());
      },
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
    expect(revalidated()).toEqual(["/", "/search/browse", "/explore", "/e/ai-2026-12-20", "/p/gdg-colombo", "/u/nimali"]);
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

  it("rejects a person without consent before touching the database (FR-TYPE-13)", async () => {
    const { client, calls } = fakeClient({});
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const r = await submitEventAction({
      ...validInput,
      people: [{ name: "Nimali", role: "speaker", title: "", link_url: "", consent: false }],
    });

    expect(r).toMatchObject({ ok: false, field: "people" });
    expect(calls).toEqual([]);
  });

  it("rejects non-https person link_url (http:// and javascript:)", async () => {
    const { client, calls } = fakeClient({});
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    for (const badUrl of ["http://example.com", "javascript:alert(1)"]) {
      const r = await submitEventAction({
        ...validInput,
        people: [{ name: "Nimali", role: "speaker", title: "", link_url: badUrl, consent: true }],
      });
      expect(r).toMatchObject({ ok: false, field: "people" });
    }
    expect(calls).toEqual([]);
  });

  it("maps client person keys to inserted DB ids when saving schedule links", async () => {
    const { client, calls } = fakeClient({
      events: [{ id: "e1", slug: "ai-2026-12-20", status: "pending", auto_approved: false, host_page_id: null, submitted_by: "user-1" }],
      event_people: [[{ id: "db-person-1" }]],
    });
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const r = await submitEventAction({
      ...validInput,
      people: [{ id: "client-p-1", name: "Nimali Perera", role: "speaker", title: "", link_url: "", consent: true }],
      schedule: [
        {
          starts_at: "2026-12-20T18:00:00+05:30",
          ends_at: "",
          title: "Opening",
          description: "",
          track: "",
          person_ids: ["client-p-1", "unknown-key"],
        },
      ],
    });

    expect(r).toMatchObject({ ok: true });
    expect(calls).toContainEqual({
      table: "event_schedule",
      op: "insert",
      payload: [
        {
          event_id: "e1",
          starts_at: "2026-12-20T18:00:00+05:30",
          ends_at: null,
          title: "Opening",
          description: null,
          track: null,
          person_ids: ["db-person-1"],
        },
      ],
    });
  });

  it("writes the submitter note and People/Schedule rows for the new event (#26)", async () => {
    const { client, calls } = fakeClient({
      events: [{ id: "e1", slug: "ai-2026-12-20", status: "pending", auto_approved: false, host_page_id: null, submitted_by: "user-1" }],
    });
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const r = await submitEventAction({
      ...validInput,
      submitter_note: "Please check our Facebook page too.",
      people: [{ name: "Nimali Perera", role: "speaker", title: "", link_url: "", consent: true }],
      schedule: [{ starts_at: "2026-12-20T18:00:00+05:30", ends_at: "", title: "Opening", description: "", track: "", person_ids: [] }],
    });

    expect(r).toMatchObject({ ok: true });
    expect(r.ok && r.failedSections).toBeUndefined();
    expect(calls).toContainEqual({ table: "event_review", op: "update", payload: { submitter_note: "Please check our Facebook page too." } });
    expect(calls).toContainEqual({
      table: "event_people",
      op: "insert",
      payload: [{ event_id: "e1", name: "Nimali Perera", role: "speaker", title: null, link_url: null }],
    });
    expect(calls).toContainEqual({
      table: "event_schedule",
      op: "insert",
      payload: [{ event_id: "e1", starts_at: "2026-12-20T18:00:00+05:30", ends_at: null, title: "Opening", description: null, track: null, person_ids: [] }],
    });
  });

  it("still reports success if a section write fails - the event itself already saved", async () => {
    const { client } = fakeClient(
      { events: [{ id: "e1", slug: "ai-2026-12-20", status: "pending", auto_approved: false, host_page_id: null, submitted_by: "user-1" }] },
      null,
      { event_people: { message: "section_not_allowed" } },
    );
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const r = await submitEventAction({
      ...validInput,
      people: [{ name: "Nimali Perera", role: "speaker", title: "", link_url: "", consent: true }],
    });

    expect(r).toMatchObject({ ok: true, failedSections: ["People"] });
  });
});

describe("editEventAction (FR-VER-3)", () => {
  const eventId = "00000000-0000-4000-c000-000000000011";

  it("reports the failed section and refreshes public data after a partial edit", async () => {
    const event = { slug: "ai-event", status: "approved", host_page_id: null, submitted_by: "user-1" };
    const { client } = fakeClient({ events: [event, event] }, null, { event_schedule: { message: "unavailable" } });
    vi.mocked(createUserClient).mockResolvedValue(client as never);
    const r = await editEventAction({ eventId, title: "New event title", schedule: [] });
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("Schedule") });
    expect(revalidated()).toContain("/e/ai-event");
  });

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
    expect(revalidated()).toEqual(["/", "/search/browse", "/explore", "/e/ai-2026-12-20", "/u/nimali"]);
  });

  it("sends a new cover path, and clears it when the cover is removed (FR-SUB-6)", async () => {
    const path = "event-covers/22222222-2222-4222-8222-222222222222/33333333-3333-4333-8333-333333333333.webp";
    for (const [cover, expected] of [[path, path], ["", null]] as const) {
      const { client, calls } = fakeClient({
        events: [
          { slug: "ai-2026-12-20", status: "approved", host_page_id: null, submitted_by: "user-1" },
          { slug: "ai-2026-12-20", status: "approved", host_page_id: null, submitted_by: "user-1" },
        ],
        profiles: [{ handle: "nimali" }],
      });
      vi.mocked(createUserClient).mockResolvedValue(client as never);

      const r = await editEventAction({ eventId, cover_path: cover });

      expect(r).toMatchObject({ ok: true });
      expect(calls.find((c) => c.table === "events" && c.op === "update")?.payload).toEqual({ cover_path: expected });
    }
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

  it("does not update or delete unchanged people/schedule rows on edit (FR-SUB-8)", async () => {
    const personId = "22222222-2222-4222-8222-222222222222";
    const schedId = "33333333-3333-4333-8333-333333333333";
    const { client, calls } = fakeClient({
      events: [
        { slug: "ai-2026-12-20", status: "approved", host_page_id: null, submitted_by: "user-1" },
        { slug: "ai-2026-12-20", status: "approved", host_page_id: null, submitted_by: "user-1" },
      ],
      event_people: [[{ id: personId, name: "Nimali", role: "speaker", title: null, link_url: null }]],
      event_schedule: [
        [
          {
            id: schedId,
            starts_at: "2026-12-20T12:30:00Z", // same instant as 18:00+05:30
            ends_at: null,
            title: "Opening",
            description: null,
            track: null,
            person_ids: [personId],
          },
        ],
      ],
    });
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const r = await editEventAction({
      eventId,
      people: [{ id: personId, name: "Nimali", role: "speaker", title: "", link_url: "", consent: true }],
      schedule: [
        {
          id: schedId,
          starts_at: "2026-12-20T18:00:00+05:30",
          ends_at: "",
          title: "Opening",
          description: "",
          track: "",
          person_ids: [personId],
        },
      ],
    });

    expect(r).toMatchObject({ ok: true, publishedWithoutReview: true });
    expect(calls.filter((c) => c.table === "event_people" && c.op !== "select")).toEqual([]);
    expect(calls.filter((c) => c.table === "event_schedule" && c.op !== "select")).toEqual([]);
  });

  it("saves key date changes, removals first, and leaves unchanged rows alone (FR-TYPE-18)", async () => {
    const [closesId, talkId, dropId] = ["4", "5", "6"].map((n) => `${n.repeat(8)}-${n.repeat(4)}-4${n.repeat(3)}-8${n.repeat(3)}-${n.repeat(12)}`);
    const { client, calls } = fakeClient({
      events: [
        { slug: "ai-2026-12-20", status: "approved", host_page_id: null, submitted_by: "user-1" },
        { slug: "ai-2026-12-20", status: "approved", host_page_id: null, submitted_by: "user-1" },
      ],
      event_key_dates: [[
        { id: closesId, kind: "registration_closes", title: "Registration closes", at: "2026-12-09T18:30:00Z", has_time: false },
        { id: talkId, kind: "other", title: "Workshop", at: "2026-12-12T04:30:00Z", has_time: true },
        { id: dropId, kind: "deadline", title: "Proposals", at: "2026-12-11T18:30:00Z", has_time: false },
      ]],
    });
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const r = await editEventAction({
      eventId,
      key_dates: [
        { id: closesId, kind: "registration_closes", title: "Registration closes", at: "2026-12-10T00:00:00+05:30", has_time: false },
        { id: talkId, kind: "other", title: "1st workshop", at: "2026-12-12T10:00:00+05:30", has_time: true },
        { kind: "other", title: "Results", at: "2026-12-14T00:00:00+05:30", has_time: false },
      ],
    });

    expect(r).toMatchObject({ ok: true, publishedWithoutReview: true });
    const writes = calls.filter((c) => c.table === "event_key_dates" && c.op !== "select");
    expect(writes.map((c) => c.op)).toEqual(["delete", "update", "insert"]);
    expect(writes[1].payload).toMatchObject({ title: "1st workshop" });
    expect(writes[2].payload).toEqual([expect.objectContaining({ event_id: eventId, title: "Results" })]);
  });

  it("rejects two dates of a single kind before reaching the database (FR-TYPE-18)", async () => {
    const { client, calls } = fakeClient({});
    vi.mocked(createUserClient).mockResolvedValue(client as never);
    const date = { kind: "registration_closes" as const, title: "Registration closes", at: "2026-12-10T00:00:00+05:30", has_time: false };

    const r = await editEventAction({ eventId, key_dates: [date, date] });

    expect(r).toMatchObject({ ok: false });
    expect(calls.filter((c) => c.op !== "select")).toEqual([]);
  });

  it("rejects invalid details for the event's type/subtype on edit (FR-TYPE-8, -16)", async () => {
    const { client } = fakeClient({
      events: [
        { slug: "ctf-2026", status: "approved", host_page_id: null, submitted_by: "user-1", type: "hackathons", subtype: "ctf" },
      ],
    });
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const r = await editEventAction({
      eventId,
      details: { ctf_format: "quiz" },
    });

    expect(r).toMatchObject({ ok: false, field: "details" });
  });

  it("validates details against updated type/subtype when type changes in the same edit", async () => {
    const { client } = fakeClient({
      events: [
        { slug: "meetup-2026", status: "approved", host_page_id: null, submitted_by: "user-1", type: "meetups", subtype: null },
        { slug: "meetup-2026", status: "approved", host_page_id: null, submitted_by: "user-1" },
      ],
    });
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const r = await editEventAction({
      eventId,
      type: "workshops",
      details: { level: "beginner" },
    });

    expect(r).toMatchObject({ ok: true });
  });
});

describe("cancelEventAction (FR-SUB-9)", () => {
  const eventId = "00000000-0000-4000-c000-000000000011";

  it("revalidates the event's own URL on success", async () => {
    const { client } = fakeClient({
      events: [{ slug: "ai-2026-12-20", host_page_id: "p1", submitted_by: "user-1" }],
      pages: [{ handle: "gdg-colombo" }],
      profiles: [{ handle: "nimali" }],
    });
    vi.mocked(createUserClient).mockResolvedValue(client as never);

    const r = await cancelEventAction({ eventId });

    expect(r).toMatchObject({ ok: true });
    expect(revalidated()).toEqual(["/", "/search/browse", "/explore", "/e/ai-2026-12-20", "/p/gdg-colombo", "/u/nimali"]);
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
