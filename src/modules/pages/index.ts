/**
 * pages: pages (clubs, companies, communities, event series), ownership transfer, page admins (T2).
 * Public API of the module. Other modules and src/app import ONLY from "@/modules/pages".
 */
export {
  getPageVerificationStatus,
  getPublicPage,
  getRestrictedPage,
  listMyPages,
  listMyPagesWithStatus,
  listPagesNeedingReconfirmation,
  type MyPage,
  type MyPageWithStatus,
  type PageDetail,
  type PublicPageVerification,
  type ReconfirmVerificationPage,
} from "./queries";

export { listPageSitemapRows, type PageSitemapRow } from "./sitemap-queries";

// FR-PAGE-2 (#31): create a page.
export { createPageAction } from "./actions";
export {
  createPageSchema,
  PAGE_LINK_KEYS,
  PAGE_TYPES,
  type ActionResult as CreatePageActionResult,
  type CreatePageInput,
  type PageType,
} from "./schemas";
export { PageCreateForm } from "./page-create-form";
export { PageDetailView } from "./page-detail-view";
