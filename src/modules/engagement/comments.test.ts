import { describe, expect, it } from "vitest";
import { messages } from "@/lib/messages/en";
import {
  commentAuthor,
  commentRowSchema,
  mapCommentRow,
  postCommentSchema,
  type CommentRow,
  type RawListCommentsRow,
} from "./comments";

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

describe("mapCommentRow", () => {
  const raw: RawListCommentsRow = {
    id: base.id,
    parent_id: base.parent_id,
    author_id: base.author_id,
    author_handle: base.author_handle,
    author_display_name: base.author_display_name,
    author_avatar_url: base.author_avatar_url,
    body: base.body,
    hidden: base.hidden,
    deleted: base.deleted,
    created_at: base.created_at,
    is_organiser: base.is_organiser,
    is_admin: base.is_admin,
  };

  it("marks the author deleted when the row has no author but isn't itself deleted", () => {
    const row = mapCommentRow({ ...raw, author_id: null, author_handle: null, author_display_name: null });
    expect(row.author_deleted).toBe(true);
  });

  it("does not mark a comment's own deletion as an account deletion", () => {
    const row = mapCommentRow({ ...raw, deleted: true, author_id: null, body: null });
    expect(row.author_deleted).toBe(false);
  });

  it("leaves a normal row with an author alone", () => {
    expect(mapCommentRow(raw)).toEqual(base);
  });
});

describe("postCommentSchema (FR-CMT-1)", () => {
  const eventId = "30000000-0000-4000-8000-000000000001";

  it("accepts a top-level comment or a reply", () => {
    expect(postCommentSchema.safeParse({ eventId, body: "Nice event!" }).success).toBe(true);
    expect(postCommentSchema.safeParse({ eventId, parentId: eventId, body: "Agreed" }).success).toBe(true);
  });

  it("rejects an empty or over-long body", () => {
    expect(postCommentSchema.safeParse({ eventId, body: "" }).success).toBe(false);
    expect(postCommentSchema.safeParse({ eventId, body: "   " }).success).toBe(false);
    expect(postCommentSchema.safeParse({ eventId, body: "x".repeat(2001) }).success).toBe(false);
  });
});
