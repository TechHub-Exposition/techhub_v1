# Monitoring and alerts (NFR-COST-4, NFR-REL-5)

Phone push alerts (ntfy), job heartbeats (healthchecks.io), database security checks and the key
audit: `docs/runbooks/alerts-and-keys.md`. Cloudflare firewall (WAF) and DNSSEC on `exposition.lk`:
`docs/runbooks/cloudflare-waf.md`.

| Signal | How | Who hears it |
|---|---|---|
| Workers requests at 70% of the daily quota | `.github/workflows/usage-alert.yml`, every 3 hours | `ops-alert` issue, emailed to `ALERT_ASSIGNEES`; red run emails whoever last changed the schedule |
| CPU-limit errors (1102, `exceededCpu`) | Same workflow, last 200 minutes | Same |
| `/` down | UptimeRobot Free, 5-minute HTTP check | Email to the team |
| Weekly Workers summary | Cloudflare notification (Free) | Email; informational only |

Cloudflare's Free-plan notifications cannot alert on a request-count threshold or on CPU-limit
errors (only a weekly summary and a "CPU above the 7-day average" report), so NFR-COST-4 polls the
GraphQL Analytics API from GitHub Actions instead.

## One-time setup (lead)

### Quota and CPU alert

1. **Cloudflare token.** My Profile > API Tokens > Create Token > Create Custom Token.
   - Name: `techhub-analytics-read`
   - Permissions: **Account** / **Account Analytics** / **Read**. Nothing else.
   - Account Resources: Include / the account that runs prod. Once prod is live that is Sasi's
     account (`docs/setup-accounts.md` §8), not ours: the quota that matters is prod's.
   - No expiry is fine for a read-only analytics token; set one if you prefer and note it here.
2. **GitHub environment `monitoring`** (Settings > Environments > New environment):
   - Secret `CF_ANALYTICS_TOKEN`: the token above.
   - Secret `CLOUDFLARE_ACCOUNT_ID`: the account id (Workers & Pages overview, right column).
   - Variable `ALERT_ASSIGNEES`: comma-separated GitHub logins who get the alert by email.
   - Deployment branches: **Selected branches** > `main` only. No required reviewer, or every
     scheduled run waits for an approval.
3. **Test alert (SRS acceptance).** Actions > Usage alert > Run workflow, `alert_pct` = `0`. Expect
   a red run and an issue titled `[ops-alert] TEST: ...` assigned to `ALERT_ASSIGNEES`, plus the
   email. Close the issue.
4. Each assignee: check GitHub > Settings > Notifications has **Email** on for "Participating,
   @mentions and custom". Assignment counts as participating.

Locally (read-only, same token): `CF_ANALYTICS_TOKEN=... CF_ACCOUNT_ID=... make cf-usage`.

### Uptime check on `/`

Prod answers only on `techhub.exposition.lk` (`workers_dev` is off for `env.prod`). Dev is not
watched: it is not production, and once Cloudflare Access is enabled (deferred, setup-accounts §6)
it answers 200 with a login page even when the app is down. So the monitor goes on prod once the first `v*` release is live and DNS resolves.

1. Sign up at uptimerobot.com (Free plan: 50 monitors, 5-minute checks, commercial use allowed).
2. My Settings > Alert Contacts: add each teammate's email and confirm the verification mail.
3. New monitor: type **HTTP(s)**, name `techhub prod /`, URL `https://techhub.exposition.lk/`,
   interval 5 minutes, alert contacts: all of the above.
4. Test: add a second monitor on `https://techhub.exposition.lk/this-path-does-not-exist`
   (it returns 404, which counts as down). Expect a "down" email within ~10 minutes. Delete it.

At 5 minutes the check costs 288 Worker requests a day (0.3% of the quota).

## When an alert fires

**Quota (70%).** Look at the per-Worker table in the issue.
- `techhub-dev` or previews high: someone is load-testing dev or a preview is crawled. Stop it.
- `techhub` high: check Workers analytics for bots vs humans and the top paths. Crawlers are
  wanted traffic (threat model: crawlers use the quota), so don't block them. The planned response
  is the Workers Paid upgrade ($5/month, SRS C-2 exception), approved by the owner named for OI-5.
- At 100% Cloudflare serves error 1027 until 00:00 UTC (05:30 Asia/Colombo).

**CPU-limit errors (1102).** Workers Observability > Logs, filter outcome `exceededCpu`, find the
route. Usual causes: an uncached page (missing `revalidate`), OG image rendering, a heavy query
result being serialized. Fix the route; if it is a legitimate cost, that is the Workers Paid
trigger (NFR-PERF-6).

**Uptime.** Open the site. A Cloudflare 1027 page means quota (above); 1102 means CPU (above);
5xx from the app means check Workers Logs and Supabase status.

## CSP violation reports (SEC-9)

Browsers post blocked-content reports to `/api/csp-report`, which writes one `[csp]` line each to
Workers Logs (Free plan keeps them 3 days). Nothing is stored in KV or the database.

1. Cloudflare > Workers & Pages > `techhub` > Observability > Logs, search `[csp]`.
2. Read `directive` and `blocked`. A host or script we use ourselves means the policy in
   `src/lib/security-headers.ts` is missing it: fix that before enforcing. An unknown host, or
   `inline`/`eval` on one page only, is usually a visitor's browser extension.
3. Anyone can post fake reports, so treat a line as a hint and reproduce it in a browser.

The policy is still Report-Only. Enforce it (#81) once a few days of prod logs show nothing of ours.

## Limits of this setup

- Analytics are sampled, so counts are estimates. 70% leaves margin for that.
- The schedule is every 3 hours to stay inside 2,000 Actions minutes/month on a private repo, and
  GitHub can delay scheduled runs. A sudden flood can hit 100% between checks; the uptime monitor
  catches that as an outage.
