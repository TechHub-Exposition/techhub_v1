/**
 * pages: pages (clubs, companies, communities, event series), ownership transfer, page admins (T2).
 * Public API of the module. Other modules and src/app import ONLY from "@/modules/pages".
 */
export {
  getPageManageInfo,
  getPageVerificationStatus,
  listMyPages,
  listPagesNeedingReconfirmation,
  type MyPage,
  type PageManageInfo,
  type PageMember,
  type PublicPageVerification,
  type ReconfirmVerificationPage,
} from "./queries";

export { PageMembersManager } from "./page-members-manager";
export { listPageSitemapRows, type PageSitemapRow } from "./sitemap-queries";
