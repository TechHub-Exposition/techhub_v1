import { describe, expect, it } from "vitest";
import { messages } from "@/lib/messages/en";
import { commentAuthor, commentRowSchema, type CommentRow } from "./comments";

const base: CommentRow = {
  id: "00000000-0000-4000-8000-000000000001",
  parent_id: null,
  author_id: "00000000-0000-4000-8000-000000000002",
  author_handle: "alice",
  author_display_name: "Alice",
  author_avatar_url: null,
  author_deleted: false,
  body: "Hi",
  hidden: false,
  deleted: false,
  created_at: "2026-12-05T10:00:00Z",
  is_organiser: false,
  is_admin: false,
};

describe("commentAuthor (FR-LEGAL-3)", () => {
  it("shows the author normally", () => {
    expect(commentAuthor(base)).toEqual({ kind: "user", handle: "alice", displayName: "Alice", avatarUrl: null });
  });

  it("shows 'Deleted user' when list_comments flags the author as deleted", () => {
    const row = { ...base, author_id: null, author_handle: null, author_display_name: null, author_deleted: true };
    expect(commentAuthor(row)).toEqual({ kind: "deleted-user", label: messages.comments.deletedUser });
    expect(messages.comments.deletedUser).toBe("Deleted user");
  });

  it("never shows a name for a deleted author, even if one leaks through", () => {
    expect(commentAuthor({ ...base, author_deleted: true })).toMatchObject({ kind: "deleted-user" });
  });

  it("shows no author on a comment its author removed", () => {
    const row = { ...base, deleted: true, author_id: null, author_handle: null, body: null };
    expect(commentAuthor(row)).toEqual({ kind: "none" });
  });

  it("parses a list_comments row", () => {
    expect(commentRowSchema.parse(base)).toEqual(base);
  });
});
