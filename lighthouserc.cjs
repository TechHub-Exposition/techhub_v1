// Lighthouse CI: page budgets and scores (NFR-PERF-7, NFR-SEO-5).
// Runs in .github/workflows/preview.yml against the PR preview. The workflow passes the URLs
// (--collect.url=...), because they depend on the preview address and on which events exist.
// Sizes are compressed bytes (what the browser downloads), as the SRS budgets are.

const KB = 1024;

// Checks the site does not meet yet. "warn" is shown in the log but does not fail the job.
// Switch to "error" once the follow-up issue that fixes them is merged.
const PENDING = "warn";

module.exports = {
  ci: {
    collect: {
      // Lighthouse's default is the mobile profile, which is what the SRS asks for.
      numberOfRuns: 3,
      settings: {
        // Previews send noindex, so this audit would always fail there and drag the SEO score
        // below 100. It is skipped on previews ONLY; production indexability is covered by the
        // crawlable-html e2e spec and Search Console.
        skipAudits: ["is-crawlable"],
        // GitHub's runners cannot use Chrome's sandbox (CI=true there); locally it stays on.
        ...(process.env.CI ? { chromeFlags: "--no-sandbox" } : {}),
      },
    },
    assert: {
      // "median" takes the middle value of the three loads, check by check. Not "median-run": that
      // scores one whole load, picked by paint and interactive times, which don't show a slow
      // server. So one slow answer out of three could fail the job (PR 252: 11.8 s, score 0.85).
      assertMatrix: [
        {
          // Every page.
          matchingUrlPattern: ".*",
          aggregationMethod: "median",
          assertions: {
            // CI baseline on #187's preview: 0.95 to 0.99 on all four pages (median of 3).
            "categories:performance": ["error", { minScore: 0.9 }],
            "categories:seo": ["error", { minScore: 1 }],
            "resource-summary:script:size": [PENDING, { maxNumericValue: 150 * KB }],
            // Over budget because of the JS above (HackX event page 520 KB on 2026-12-17): warn
            // until the bundle is smaller, then switch back to "error" with the JS budget.
            "resource-summary:total:size": [PENDING, { maxNumericValue: 500 * KB }],
            "resource-summary:font:count": ["error", { maxNumericValue: 2 }],
            "unsized-images": "error",
            // LCP image discoverable, not lazy, fetchpriority=high (NFR-PERF-7 "LCP image
            // preloaded"). The home feed's first cover is lazy and has no priority hint yet.
            "lcp-discovery-insight": PENDING,
          },
        },
        {
          // Event page: HTML at most 60 KB.
          matchingUrlPattern: ".*/e/[^/?#]+$",
          aggregationMethod: "median",
          assertions: {
            "resource-summary:document:size": ["error", { maxNumericValue: 60 * KB }],
          },
        },
        {
          // Landing pages: HTML at most 80 KB.
          matchingUrlPattern: ".*/events/.*",
          aggregationMethod: "median",
          assertions: {
            "resource-summary:document:size": ["error", { maxNumericValue: 80 * KB }],
          },
        },
      ],
    },
    upload: {
      // Free, no server to run. Reports are public links that expire after about a week; they
      // only show the dev preview. The workflow also keeps .lighthouseci/ as an artifact.
      target: "temporary-public-storage",
    },
  },
};
