/**
 * pages: pages (clubs, companies, communities, event series), ownership transfer, page admins (T2).
 * Public API of the module. Other modules and src/app import ONLY from "@/modules/pages".
 */
export {
  getPageFollowerCount,
  getPageVerificationStatus,
  listApprovedPages,
  listFollowedPageIds,
  listMyPages,
  listPagesNeedingReconfirmation,
  PAGE_TYPES,
  type DirectoryPage,
  type MyPage,
  type PageType,
  type PublicPageVerification,
  type ReconfirmVerificationPage,
} from "./queries";

export { FollowButton } from "./follow-button";
export { listPageSitemapRows, type PageSitemapRow } from "./sitemap-queries";
