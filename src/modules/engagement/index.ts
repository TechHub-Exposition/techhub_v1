/**
 * engagement: Interested/Going reactions and comments (T1.5), event reports (FR-VER-7, T1).
 * Public API of the module. Other modules and src/app import ONLY from "@/modules/engagement".
 */
export { commentAuthor, commentRowSchema, type CommentAuthor, type CommentRow } from "./comments";
export {
  clearReactionAction,
  getMyReactionAction,
  reportEventAction,
  setReactionAction,
  type ActionResult,
} from "./actions";
export { EVENT_REPORT_REASONS, reportEventSchema, type EventReportReason, type ReportEventInput } from "./reports";
export {
  REACTION_KINDS,
  clearReactionSchema,
  getMyReactionSchema,
  setReactionSchema,
  type ClearReactionInput,
  type GetMyReactionInput,
  type ReactionKind,
  type SetReactionInput,
} from "./reactions";
export { ReportEventButton } from "./report-button";
export { ReactionButtons } from "./reaction-buttons";
