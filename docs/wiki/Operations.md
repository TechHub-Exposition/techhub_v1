# Operations

What keeps Techhub running, and what a person has to do.

## What runs by itself

Times are Sri Lanka time.

| Job | When | Where | If it stops |
|---|---|---|---|
| Send emails | Every minute | Postgres | healthchecks.io |
| Event reminders | Daily, 6:00 PM | Postgres | Nothing alerts |
| Delete old notifications | Daily, 12:47 AM | Postgres | Nothing alerts |
| Delete unused images | Sunday, 8:47 AM | Postgres | healthchecks.io |
| Database backup, kept 35 days | Daily, 2:00 AM | GitHub Actions | Phone alert, healthchecks.io |
| Image backup, kept 14 days | Sunday, 8:30 AM | GitHub Actions | Phone alert if it fails. **A skipped run still looks green** |
| Usage alert | Every 3 hours | GitHub Actions | Red run, phone alert |
| Security alert | Hourly | GitHub Actions | Red run, phone alert. **Skips while its token is not set** |
| Uptime check | Continuous | Better Stack | [Status page](https://techhub-exposition.betteruptime.com) |

GitHub can start scheduled jobs late.

## What a person has to do

| When | Do | Steps |
|---|---|---|
| Weekly, Thursday | Release, if something user-facing merged | [Release](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/release.md) |
| After each release | Warm the cache, sign in, open an event, check Supabase's Security Advisor | [Alerts and keys, §4](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/alerts-and-keys.md) |
| Weekly | Review Dependabot pull requests | GitHub |
| Monthly | Open the latest image backup run and confirm it **uploaded a file** | Actions > Backup Storage |
| Monthly | Read Search Console | [Search Console](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/search-console.md) |
| Each semester, and at handover | Practice restoring a backup, and log it | [Backup and restore](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/backup-restore.md) |
| When someone leaves | Remove their access that day | [Accounts and access](Accounts-and-Access) |

## Release in short

1. Check staging works and `main` is green.
2. **Actions > Release > Run workflow.** Choose `patch` for fixes, `minor` for features, `major` for breaking changes.
3. Read every migration in the run summary, then approve `production`.
4. When it finishes: `make warm-preview URL=https://techhub.exposition.lk`, then check the site.

**To undo a bad release:** roll back the Worker in Cloudflare (`techhub` > Deployments), then fix it on
`main` and release a `patch`. Database changes do not roll back; write a new migration.

## Quiet periods

Exams and holidays are when free plans bite:

- GitHub turns off scheduled jobs in a public repository after 60 days without activity. **Backups would stop.** Re-enable them in the Actions tab.
- Supabase pauses a free project that has gone about a week without activity. Dev is the likely one. Resume it in the dashboard.

## All runbooks

| Runbook | For |
|---|---|
| [release](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/release.md) | Shipping, rollback, hotfixes |
| [backup-restore](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/backup-restore.md) | Restore drill and real recovery |
| [alerts-and-keys](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/alerts-and-keys.md) | Phone alerts, every key, and what to do when an alert fires |
| [monitoring](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/monitoring.md) | Usage limits and CPU errors |
| [cloudflare-waf](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/cloudflare-waf.md) | Firewall and rate limiting |
| [status-emails](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/status-emails.md) | Resend and the email queue |
| [linkedin-login](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/linkedin-login.md) | LinkedIn sign-in |
| [search-console](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/search-console.md) and [seo-crawling](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/seo-crawling.md) | Google and Bing |
| [web-analytics](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/web-analytics.md) | Visitor statistics |
| [seed-handover](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/seed-handover.md) | Giving a page to its organizer |
| [coming-soon](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/coming-soon.md) | Hiding the site behind a countdown |
| [production-launch](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/production-launch.md) | Rebuilding production from nothing |
