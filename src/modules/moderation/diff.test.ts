import { describe, expect, it } from "vitest";
import { changedFields } from "./diff";

describe("changedFields (#96)", () => {
  it("only reports keys present in the curated `after` set, ignoring administrative columns in the full previous row", () => {
    const before = {
      id: "e1",
      status: "approved",
      submitted_by: "u1",
      created_at: "2026-01-01",
      updated_at: "2026-01-02",
      approved_at: "2026-01-02",
      title: "Old Title",
      summary: "Same summary",
    };
    const after = { title: "New Title", summary: "Same summary" };

    const { before: diffBefore, after: diffAfter } = changedFields(before, after);
    expect(diffBefore).toEqual({ title: "Old Title" });
    expect(diffAfter).toEqual({ title: "New Title" });
  });

  it("returns nothing changed when every curated field matches", () => {
    const before = { id: "e1", status: "approved", title: "Same" };
    const after = { title: "Same" };
    const { before: diffBefore, after: diffAfter } = changedFields(before, after);
    expect(diffBefore).toEqual({});
    expect(diffAfter).toEqual({});
  });

  it("ignores a column that exists on the full previous row but isn't in the curated current snapshot", () => {
    // e.g. #103's previous_mode: present in previous_snapshot (the whole old row), absent from
    // currentSnapshot() until the UI is taught about it - it must not show up as a junk diff row.
    const before = { id: "e1", title: "Same", previous_mode: "online" };
    const after = { title: "Same" };
    const { before: diffBefore, after: diffAfter } = changedFields(before, after);
    expect(diffBefore).toEqual({});
    expect(diffAfter).toEqual({});
  });
});
