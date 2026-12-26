/**
 * analytics: admin view of Cloudflare Web Analytics (SRS FR-ADM-14) and platform totals from
 * Postgres (FR-ADM-15). Public API of the module.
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
export { getPlatformStats, type PlatformStats } from "./platform";
