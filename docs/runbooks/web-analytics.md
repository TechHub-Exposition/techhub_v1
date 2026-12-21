# Web analytics (Cloudflare Web Analytics)

Prod pages load Cloudflare's cookieless Web Analytics beacon (FR-ADM-14). Admins read the numbers
at **Admin > Analytics** (`/admin/analytics`), so nobody needs a Cloudflare login. Free on every plan.

```mermaid
flowchart LR
  B[Browser on techhub.exposition.lk] -- beacon.min.js --> S[static.cloudflareinsights.com]
  B -- page view --> R[cloudflareinsights.com]
  A[Admin opens /admin/analytics] --> W[techhub Worker]
  W -- cached 15 min, Cache API --> W
  W -- GraphQL, read-only token --> G[api.cloudflare.com/client/v4/graphql]
```

| Setting | Where | Value |
|---|---|---|
| `NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN` | GitHub > Settings > Environments > `production` > Variables | The `token` from the site's JS snippet (Web Analytics > site > Manage). Public. Build-time: takes effect at the next release |
| `CF_ANALYTICS_API_TOKEN` | Worker `techhub` > Settings > Variables and Secrets, type **Secret** | API token below |
| `CF_ANALYTICS_ACCOUNT_ID` | Same, type **Secret** (we commit no account ids) | Account ID of the account that holds the Web Analytics site (Account home > ⋯ > Copy account ID) |

Only the release workflow sets the beacon token, so dev, previews and local builds send nothing.
Use Secrets (not plain-text variables) on the Worker: `wrangler deploy` replaces plain variables
with the ones in `wrangler.jsonc`, but keeps secrets.

## Create the API token

Cloudflare dashboard > profile icon > **My Profile > API Tokens > Create Token > Custom token**:

- Name: `techhub-admin-analytics-read`
- Permissions: **Account | Account Analytics | Read** (nothing else)
- Account Resources: **Include | <the account that holds techhub.exposition.lk's Web Analytics site>**
- Client IP filtering: none (Workers egress IPs vary). TTL: optional.

Paste it once into the Worker secret, never into chat, a prompt or the repo. Check it from your own
machine with:

```sh
curl -s https://api.cloudflare.com/client/v4/graphql -H "Authorization: Bearer $TOKEN" \
  -d '{"query":"{ viewer { accounts(filter:{accountTag:\"<account id>\"}) { rumPageloadEventsAdaptiveGroups(limit:1, filter:{date_geq:\"2026-12-21\"}) { count } } } }"}'
```

## Limits and cost

- The admin page caches each range (7 or 30 days) for 15 minutes in the Workers Cache API: no KV
  writes, one GraphQL subrequest per range per 15 minutes at most.
- Cloudflare keeps Web Analytics data 6 months; the API refuses ranges over ~31 days.
- Counts exclude traffic Cloudflare marks as bots. Ad blockers block the beacon, so real traffic
  is somewhat higher.
- Rotate: create a new token, update the secret, delete the old token.
