/**
 * pages: pages (clubs, companies, communities, event series), ownership transfer, page admins (T2).
 * Public API of the module. Other modules and src/app import ONLY from "@/modules/pages".
 */
export {
  getPageVerificationStatus,
  listPagesNeedingReconfirmation,
  type PublicPageVerification,
  type ReconfirmVerificationPage,
} from "./queries";
