/**
 * analytics: admin view of Cloudflare Web Analytics (SRS FR-ADM-11). Public API of the module.
 * Other modules and src/app import ONLY from "@/modules/analytics".
 */
export {
  ANALYTICS_RANGES,
  getSiteAnalytics,
  type AnalyticsRange,
  type AnalyticsResult,
  type Ranked,
  type SiteAnalytics,
} from "./cloudflare";
