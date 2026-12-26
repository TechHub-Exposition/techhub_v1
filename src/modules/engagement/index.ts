/**
 * engagement: Interested/Going reactions and comments (T1.5), event reports (FR-VER-7, T1).
 * Public API of the module. Other modules and src/app import ONLY from "@/modules/engagement".
 */
export {
  commentAuthor,
  commentIdSchema,
  commentRowSchema,
  mapCommentRow,
  postCommentSchema,
  type CommentAuthor,
  type CommentIdInput,
  type CommentRow,
  type PostCommentInput,
  type RawListCommentsRow,
} from "./comments";
export {
  clearReactionAction,
  deleteCommentAction,
  getMyReactionAction,
  getMyReactionsAction,
  hideCommentAction,
  postCommentAction,
  reportCommentAction,
  reportEventAction,
  setReactionAction,
  type ActionResult,
} from "./actions";
export {
  COMMENT_REPORT_REASONS,
  EVENT_REPORT_REASONS,
  reportCommentSchema,
  reportEventSchema,
  type CommentReportReason,
  type EventReportReason,
  type ReportCommentInput,
  type ReportEventInput,
} from "./reports";
export {
  REACTION_KINDS,
  clearReactionSchema,
  getMyReactionSchema,
  getMyReactionsSchema,
  setReactionSchema,
  type ClearReactionInput,
  type GetMyReactionInput,
  type GetMyReactionsInput,
  type ReactionKind,
  type SetReactionInput,
} from "./reactions";
export { ReportEventButton } from "./report-button";
export { ReactionButtons } from "./reaction-buttons";
export { CardReactions } from "./card-reactions";
export { useReaction } from "./use-reaction";
export { CommentSection } from "./comment-section";
export { RemoveReactionButton } from "./remove-reaction-button";
