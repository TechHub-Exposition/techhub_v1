# Troubleshooting

## The live site

| You see | Likely cause | Do |
|---|---|---|
| Error 1102, on some pages | A cold page used more than 10 ms of CPU | Reload. After a release, run `make warm-preview URL=https://techhub.exposition.lk`. If it is constant, see [monitoring](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/monitoring.md) |
| Error 1027, on every page | The account's daily request quota is used up | It resets at 5:30 AM Sri Lanka time. Look for a flood in Cloudflare's analytics |
| Countdown page instead of the site | The `COMING_SOON_KEY` secret is set on the Worker | [coming-soon](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/coming-soon.md) |
| The site broke after a release | The release | Roll back the Worker, then fix forward: [release](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/release.md#rollback) |
| An approved event is missing from the home page | Cached page | It refreshes within an hour. If not, check the event's status and end time |
| Every event submission is rejected | `TURNSTILE_SECRET` is missing, or the widget's hostname is wrong | [setup-accounts, §7](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/setup-accounts.md) |
| Sign-in fails for everyone | Redirect URL or provider settings in Supabase | [setup-accounts](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/setup-accounts.md#google-oauth-fr-auth-11) and Supabase's Auth logs |
| Emails do not arrive | Daily cap, missing Vault key, or stopped job | [status-emails](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/status-emails.md) |
| An admin appeared that nobody added | Possibly a leaked database password | Act now: [when an alert fires](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/alerts-and-keys.md#when-an-alert-fires) |

To find a server error, open Cloudflare > Workers & Pages > `techhub` > Logs and search for the code in the alert.

## Releases and CI

| You see | Do |
|---|---|
| "has not passed staging" | Wait for CI, Deploy staging and the Cloudflare build on that commit, or fix the red one |
| The release waits forever | The lead has not approved `production`, or no longer has access |
| Failed after "Apply migrations" | The database has already changed. Fix forward with a new release |
| Database connection fails | Use the Session pooler address, not `db.<ref>.supabase.co` |
| A preview test fails on a different page each time | Usually the CPU limit. Re-run the job once before investigating |
| Scheduled jobs stopped | GitHub disables them after 60 days without activity. Re-enable each one in the Actions tab |

## On your machine

| You see | Do |
|---|---|
| Changes to `.env.local` have no effect | Restart `make dev` |
| `make` is not found on Windows | Install GNU make and use Git Bash |
| Works in `make dev`, fails on the preview | Run `make preview`: Workers do not support every Node feature |
| "permission denied" from the database | A missing grant or policy. Fix it in a migration, and never use the secret key |
| An import is rejected by ESLint | Import from `@/modules/<name>`, not from a file inside it |

## Still stuck?

Search closed [issues](https://github.com/TechHub-Exposition/techhub_v1/issues?q=is%3Aissue) and
[pull requests](https://github.com/TechHub-Exposition/techhub_v1/pulls?q=is%3Apr): most problems here
have happened before. When you solve a new one, add it to this page.
