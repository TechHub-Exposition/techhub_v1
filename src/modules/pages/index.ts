/**
 * pages: pages (clubs, companies, communities, event series), ownership transfer, page admins (T2).
 * Public API of the module. Other modules and src/app import ONLY from "@/modules/pages".
 */
export {
  getPageVerificationStatus,
  listMyPages,
  listPagesNeedingReconfirmation,
  type MyPage,
  type PublicPageVerification,
  type ReconfirmVerificationPage,
} from "./queries";

export { listPageSitemapRows, type PageSitemapRow } from "./sitemap-queries";
