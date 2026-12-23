# Getting started

From nothing to your first merged change.

## 1. Get access

Ask the lead for:

- Write access to the GitHub repository.
- The **dev** Supabase URL and publishable key, if you will work against the shared dev project.

You do not need production access to develop. Turn on two-factor sign-in on GitHub first.

## 2. Install the tools

- Node 22 or later (the version in `.nvmrc`), then `corepack enable`. Use pnpm, never npm.
- GNU make and gitleaks. On Windows, run `make` from Git Bash.
- Docker, for the local database and its tests.

## 3. Run the site

```sh
git clone https://github.com/TechHub-Exposition/techhub_v1.git
cd techhub_v1
make install && make hooks
cp .env.example .env.local
```

Then choose a database:

| | Local Supabase | Shared dev project |
|---|---|---|
| Good for | Migrations, database tests, anything destructive | Interface work with realistic data |
| Do | `make db-start`, then copy the URL and key it prints into `.env.local` | Put the dev URL and key from the lead into `.env.local` |
| Sign-in | Needs a dev Google client in `supabase/.env` | Works |

Run `make dev` and open http://localhost:3000. Restart it after changing `.env.local`. Never put
production values in that file, and never commit it.

Details: [local developer setup](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/setup-accounts.md#local-developer-setup).

## 4. Read before you write code

1. [Architecture](Architecture), then the security rules in [`AGENTS.md`](https://github.com/TechHub-Exposition/techhub_v1/blob/main/AGENTS.md). They are not optional.
2. The `index.ts` of the module you will touch. It lists everything the module offers.
3. Next.js 16 differs from most tutorials. Its own docs are in `node_modules/next/dist/docs/`.

## 5. Make a change

```mermaid
flowchart LR
  I[Issue] --> B["Branch<br/>feat/123-name"] --> C[make check] --> PR[Pull request] --> CI["CI + preview site"] --> R[Review] --> M[Squash merge] --> S[Staging]
```

- One issue, one branch, one pull request, with `Closes #123` in the description.
- Name the pull request like `feat(events): add landing pages`. Release notes are built from these names.
- Each pull request gets its own preview site, tested automatically with Playwright and Lighthouse.
- Text that users see goes in `src/lib/messages/en.ts`, in US English.
- After merging, check your change on staging.

If you changed `supabase/`, follow the [Database guide](Database-Guide) too.

## Good first changes

Fix a sentence in `src/lib/messages/en.ts`, add a missing unit test beside a file in `src/lib/`, or
pick an open [good first issue](https://github.com/TechHub-Exposition/techhub_v1/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22).
