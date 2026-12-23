<p align="center">
  <a href="https://techhub.exposition.lk"><img src="public/og/default.png" alt="Techhub: every tech event in Sri Lanka" width="640"></a>
</p>

# Techhub

[![CI](https://github.com/TechHub-Exposition/techhub_v1/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/TechHub-Exposition/techhub_v1/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/TechHub-Exposition/techhub_v1)](https://github.com/TechHub-Exposition/techhub_v1/releases)

One place to discover every tech event in Sri Lanka: meetups, workshops, hackathons, conferences,
career fairs and webinars. Techhub is part of [Exposition](https://exposition.lk), an initiative of
the Industrial Management Science Students' Association (IMSSA), University of Kelaniya.

**[Website](https://techhub.exposition.lk)** ·
**[Status](https://techhub-exposition.betteruptime.com/)** ·
**[Wiki](https://github.com/TechHub-Exposition/techhub_v1/wiki)** ·
**[Releases](https://github.com/TechHub-Exposition/techhub_v1/releases)**

## What it does

- **Anyone** can browse, search and filter events, view organizers' pages, and add events to a calendar. No login.
- **Members** sign in with Google or LinkedIn to mark events Interested or Going, comment, follow pages and get notifications.
- **Organizers** request an account, create a page for their club or company, and submit events from it.
- **Admins** review pages and events before they go public, and handle reports.

## Run it locally

You need Node 22 or later (`.nvmrc`), GNU make, gitleaks, and Docker for the local database. On Windows, run
`make` from Git Bash. The package manager is pnpm, pinned in `package.json`.

```bash
git clone https://github.com/TechHub-Exposition/techhub_v1.git
cd techhub_v1
corepack enable
make install && make hooks
cp .env.example .env.local
make db-start     # local Supabase in Docker; prints the API URL and publishable key
make dev          # http://localhost:3000
```

Put the URL and publishable key that `make db-start` prints into `.env.local` before `make dev`.
Browsing works with that alone. Signing in also needs a Google or LinkedIn test client: see
[local developer setup](docs/setup-accounts.md#local-developer-setup).

| Command | What it does |
|---|---|
| `make help` | Lists every target |
| `make check` | Lint, type check and unit tests. Run before every push |
| `make db-reset && make db-test` | Rebuilds the local database and runs the security tests |
| `make preview` | Runs the real Cloudflare Worker build on http://localhost:8787 |

## How it is built

```mermaid
flowchart LR
  B[Browser] --> W["Next.js on Cloudflare Workers<br/>cached public pages, Server Actions"]
  W -->|"publishable key + user's JWT"| P[("Supabase Postgres<br/>row-level security")]
  B -.->|"direct API calls get<br/>the same rules"| P
  B -->|Google / LinkedIn sign-in| A[Supabase Auth]
  P -->|scheduled job| R[Resend email]
```

Next.js 16 (App Router, TypeScript) on Cloudflare Workers through OpenNext; Supabase for the
database, sign-in and images; Tailwind CSS v4. Everything runs on free plans.

**The database is the security boundary.** The Supabase key in the browser is public, so every access
rule lives in Postgres. Checks in the app only improve the experience.

```
src/app/              routes only
src/modules/<name>/   features; other code imports only their index.ts
src/lib/              shared code with no business rules
supabase/             migrations and database tests
e2e/                  Playwright tests
docs/                 setup, runbooks, decisions, and the source of the wiki
```

## From merge to production

Every merge to `main` deploys to staging. Production changes only through **Actions > Release**, which
needs the lead's approval and takes a backup first. See the [release runbook](docs/runbooks/release.md).

## Documentation

| I want to | Read |
|---|---|
| Understand the project from scratch | [Wiki](https://github.com/TechHub-Exposition/techhub_v1/wiki) |
| Contribute code | [CONTRIBUTING.md](CONTRIBUTING.md) |
| Know the code and security rules (also used by coding agents) | [AGENTS.md](AGENTS.md) |
| Set up accounts and environments | [docs/setup-accounts.md](docs/setup-accounts.md) |
| Release, restore a backup, or respond to an alert | [docs/runbooks/](docs/runbooks/) |
| Know why something was built this way | [docs/decisions/](docs/decisions/) |
| Take over the project | [Handover guide](docs/wiki/Handover.md) |

## Alerts
<img width="913" height="486" alt="image" src="https://github.com/user-attachments/assets/2d68a282-9d32-48de-8d56-2b92ad170a40" />


## Security

Do not open a public issue for a vulnerability. Email **privacy@exposition.lk**.

## License

There is no open-source license on this repository. The code is public to read, but ask the Techhub
team before reusing it. The Satoshi font has [its own license](public/fonts/satoshi-FFL.txt).
