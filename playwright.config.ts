import { defineConfig, devices } from "@playwright/test";

// NFR-MNT-4. Two targets:
//  - local (default): http://localhost:3000. Reuses a running `make dev`, or starts one.
//  - CI: E2E_BASE_URL is the PR Worker Preview. If previews are gated by Cloudflare Access, set
//    CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET (see e2e/fixtures.ts); otherwise leave them unset.
const baseURL = process.env.E2E_BASE_URL || "http://localhost:3000";
const isLocal = !process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    // NFR-L10N-1: rendering must not depend on the browser's time zone.
    timezoneId: "America/New_York",
    trace: "retain-on-failure",
  },
  // Chromium only: keeps CI minutes low. Add browsers for the NFR-UX-4 smoke pass if needed.
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: isLocal
    ? { command: "pnpm run dev", url: baseURL, reuseExistingServer: true, timeout: 120_000 }
    : undefined,
});
