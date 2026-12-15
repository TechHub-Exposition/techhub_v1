/**
 * Comment rows from public.list_comments() mapped for display. Pure: no server or client imports,
 * so the comment UI (server or client) and tests share it.
 */
import { z } from "zod";
import { postgresId } from "@/lib/postgres-id";
import { messages } from "@/lib/messages/en";

export const commentRowSchema = z.object({
  id: z.uuid(),
  parent_id: z.uuid().nullable(),
  author_id: z.uuid().nullable(),
  author_handle: z.string().nullable(),
  author_display_name: z.string().nullable(),
  author_avatar_url: z.string().nullable(),
  author_deleted: z.boolean(),
  body: z.string().nullable(),
  hidden: z.boolean(),
  deleted: z.boolean(),
  created_at: z.string(),
  is_organiser: z.boolean(),
  is_admin: z.boolean(),
});
export type CommentRow = z.infer<typeof commentRowSchema>;

/**
 * Who a comment shows as. "deleted-user" is FR-LEGAL-3: the author deleted their account, so the
 * comment stays but carries no name, handle or avatar, only messages.comments.deletedUser.
 * "none" is a comment its author removed (kept only because it has live replies).
 */
export type CommentAuthor =
  | { kind: "user"; handle: string; displayName: string; avatarUrl: string | null }
  | { kind: "deleted-user"; label: string }
  | { kind: "none" };

export function commentAuthor(row: CommentRow): CommentAuthor {
  if (row.deleted) return { kind: "none" };
  if (row.author_deleted || !row.author_handle) return { kind: "deleted-user", label: messages.comments.deletedUser };
  return {
    kind: "user",
    handle: row.author_handle,
    displayName: row.author_display_name ?? row.author_handle,
    avatarUrl: row.author_avatar_url,
  };
}

/** What public.list_comments() actually returns: everything in CommentRow except author_deleted,
 * which the FK (comments.author_id ... on delete set null) only lets us infer client-side. */
export type RawListCommentsRow = Omit<CommentRow, "author_deleted">;

export function mapCommentRow(raw: RawListCommentsRow): CommentRow {
  return { ...raw, author_deleted: raw.author_id === null && !raw.deleted };
}

/** FR-CMT-1: top-level comment, or a reply (list_comments/the DB trigger reject deeper nesting). */
export const postCommentSchema = z.object({
  eventId: postgresId,
  parentId: z.uuid().nullable().optional(),
  body: z.string().trim().min(1).max(2000),
});
export type PostCommentInput = z.output<typeof postCommentSchema>;

/** Shared by delete_comment, hide_comment and unhide_comment - all take just a comment id. */
export const commentIdSchema = z.object({ commentId: z.uuid() });
export type CommentIdInput = z.output<typeof commentIdSchema>;
