/**
 * pages: pages (clubs, companies, communities, event series), ownership transfer, page admins (T2).
 * Public API of the module. Other modules and src/app import ONLY from "@/modules/pages".
 */
export {
  getPageFollowerCount,
  getPageManageInfo,
  getPageProposal,
  getPageVerificationStatus,
  getPublicPage,
  getRestrictedPage,
  listApprovedPages,
  listFollowedPageIds,
  listMyApprovedPages,
  listMyOwnedPageIds,
  listMyPages,
  listMyPagesWithStatus,
  listPagesNeedingReconfirmation,
  type DirectoryPage,
  type MyPage,
  type PageManageInfo,
  type PageProposal,
  type PageMember,
  type MyPageWithStatus,
  type PageDetail,
  type PublicPageVerification,
  type ReconfirmVerificationPage,
} from "./queries";

export { PostFollows, PostFollowButton } from "./post-follow";
export { FollowButton } from "./follow-button";
export { EventEditLink } from "./event-edit-link";
export { PageSubmitEventLink } from "./page-submit-event-link";
export { PagesToFollow } from "./pages-to-follow";
export { PageMembersManager } from "./page-members-manager";
export { listPageSitemapRows, type PageSitemapRow } from "./sitemap-queries";
export { cancelTransferAction, respondTransferAction, startTransferAction } from "./transfer-actions";
export {
  cancelTransferSchema,
  respondTransferSchema,
  startTransferSchema,
  TRANSFER_TARGET_TYPES,
  type ActionResult as TransferActionResult,
  type CancelTransferInput,
  type RespondTransferInput,
  type StartTransferInput,
  type TransferTargetType,
} from "./transfer-schemas";
export {
  listIncomingTransfers,
  listOutgoingTransfers,
  listRecentAssistedTransfers,
  type AssistedTransfer,
  type IncomingTransfer,
  type OutgoingTransfer,
} from "./transfer-queries";
export { TransferControl } from "./transfer-control";
export { TransferInbox } from "./transfer-inbox";
export { TransferMovedList } from "./transfer-moved-list";

// FR-PAGE-2 (#31): create a page; FR-PAGE-3, -4: edit it.
export { createPageAction, updatePageAction } from "./actions";
export {
  createPageSchema,
  PAGE_LINK_KEYS,
  PAGE_TYPES,
  type ActionResult as CreatePageActionResult,
  type CreatePageInput,
  type PageType,
  updatePageSchema,
  type UpdatePageInput,
} from "./schemas";
export { PageCreateForm } from "./page-create-form";
export { PageEditForm } from "./page-edit-form-lazy";
export { PageDetailView } from "./page-detail-view";

// FR-SER-1..3: event series pages and their past-edition stories.
export {
  getSeriesLink,
  getSeriesManageInfo,
  listSeriesEditions,
  type ManagedSeriesEdition,
  type SeriesEdition,
  type SeriesLink,
  type SeriesManageInfo,
} from "./series-queries";
export { deleteSeriesEditionAction, saveSeriesEditionAction } from "./series-actions";
export { saveSeriesEditionSchema, type SaveSeriesEditionInput, type SeriesActionResult } from "./series-schemas";
export { SeriesEditionsManager } from "./series-editions-manager";
