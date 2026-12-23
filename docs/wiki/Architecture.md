# Architecture

## The whole system

```mermaid
flowchart TB
  U[Browser]
  subgraph CF["Cloudflare, Exposition's account"]
    W["Worker 'techhub'<br/>Next.js through OpenNext"]
    C[("Page cache: KV + D1<br/>Durable Object queue")]
    W <--> C
  end
  subgraph SB["Supabase, techhub-prod"]
    AU["Auth<br/>Google, LinkedIn"]
    DB[("Postgres<br/>row-level security")]
    ST["Storage<br/>covers, logos"]
    J["pg_cron jobs"]
    DB <--> J
  end
  U --> W
  U -->|sign-in| AU
  U -->|uploads| ST
  U -.->|direct API calls| DB
  W -->|as the signed-in user| DB
  J --> RS[Resend] --> IN[Inbox]
  GH["GitHub Actions<br/>tests, releases, backups, alerts"] --> W
  GH --> DB
```

## Four ideas that explain most of the code

### 1. Postgres is the security boundary

The browser holds a public Supabase key, so anyone can call the database API without our website.
Every rule is therefore a row-level security policy, a grant, a trigger or a database function. The app
sends requests as the signed-in user and never holds a key that skips the rules.

### 2. Public pages are cached and know nothing about you

| | Cached page | Dynamic page |
|---|---|---|
| Examples | `/`, `/e/[slug]`, `/p/[handle]` | `/me`, `/admin`, `/submit` |
| Database client | `createPublicClient()` | `createUserClient()` |
| May read cookies | **Never** | Yes |

A cached page that read a cookie could show one person's data to everyone. Signed-in parts of public
pages load in the browser instead. When an admin approves an event, the app refreshes the affected pages.

### 3. One app, split into modules

| Module in `src/modules/` | Owns |
|---|---|
| `events` | Submission, editing, feed, search, landing pages, calendar |
| `pages` | Organizer pages, page admins, follows, transfers |
| `identity` | Sign-in, profiles, organizer accounts, account deletion |
| `engagement` | Reactions, comments, event reports |
| `moderation` | Admin queues, audit log, verification |
| `institutions` | Universities and the "From your institution" feed |
| `notifications` | Bell and notifications page |
| `analytics` | Site statistics for admins |

Other code imports a module only through its `index.ts`. `src/app/` holds thin routes and `src/lib/`
holds shared helpers. ESLint fails the build if you cross a line.

### 4. Background work runs in Postgres

Emails, reminders and image cleanup are scheduled inside the database with `pg_cron`. Their keys sit in
Supabase Vault. The website never sends mail.

## Environments

| | Local | Staging (dev) | Production |
|---|---|---|---|
| Site | `localhost:3000` | `techhub-dev` Worker | `techhub` Worker |
| Database | Docker | `techhub-dev` | `techhub-prod` |
| Cloudflare account | none | Techhub's | Exposition's |
| Updated by | you | every merge to `main` | Actions > Release |

There are two Cloudflare accounts because a Worker must be in the account that owns its domain, and
Exposition's account owns `exposition.lk`. Some documents call it "Sasi's account"; it is the
Exposition organizing committee's account.

Staging is open to the public. Never put real personal data in it.

## Limits that shape the design

| Free-plan limit | What we do about it |
|---|---|
| 10 ms of CPU per request | Cache public pages. Some cold requests still fail with error 1102; the lead accepted this |
| 3 MiB compressed Worker | CI fails when the bundle gets close. Think before adding a dependency |
| 1,000 cache writes a day per account | Keep `revalidate` at 3600 or more |
| 100,000 requests a day per account | An alert fires at 70% |
| 100 emails a day | We stop at 95 and send decisions first |
| 2 Supabase projects | Dev doubles as staging |

Moving to Workers Paid ($5 a month when last checked) removes the CPU problem but needs a payment card.

## Why it is this way

- [0001: Next.js on Cloudflare Workers with OpenNext](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/decisions/0001-opennext-spike.md)
- [0002: KV for the cache, separate dev and prod Workers](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/decisions/0002-kv-incremental-cache.md)
- [0003: staying on Workers Free](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/decisions/0003-workers-free-cpu.md)

When you make a decision the next team might question, add a numbered file there.
