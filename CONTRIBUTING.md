# Contributing

## Branching: trunk-based

- `main` is always deployable. Every merge deploys to **dev**: the `techhub-dev` Worker (Cloudflare
  Workers Build) on the `techhub-dev` Supabase project.
- Short-lived branches, 1 to 2 days: `feat/<issue#>-short-name`, `fix/<issue#>-...`, `chore/...`.
  Rebase on `main` daily.
- Every PR gets a Worker Preview behind Cloudflare Access (once credentials exist).
- `main` is **staging** (beta). **Production** (stable) gets a weekly release on Thursdays: the lead
  runs Actions > Release with `patch`, `minor` or `major`; it only releases a commit that passed
  staging, backs up prod, needs the lead's approval, then tags `vX.Y.Z` and writes the release
  notes. No release or develop branches. Details: `docs/runbooks/release.md`.
- Hotfix: `fix/` branch to `main`, then Release with `patch`, any day.
- Unfinished work merges behind a feature flag, not in a long-lived branch.

## Pull requests

- One issue, one branch, one PR, with `Closes #N`.
- Squash merge, conventional title: `feat(events): add landing pages`.
- 1 approving review and green CI. Changes under `supabase/` (and other security config, see
  `.github/CODEOWNERS`) also need the lead.
- No direct pushes to `main`. Branches are deleted after merge.

## Migrations

- Forward-only, timestamped. Never edit a merged migration; add a new one.
- If two PRs both add migrations, the second to merge rebases and re-stamps its file.
- Each new table: RLS enabled, explicit grants, pgTAP tests for anon, user, owner and admin.

## Tests

| Layer | Tool | Scope |
|---|---|---|
| Database / security | pgTAP (`make db-test`) | Every RLS policy, trigger, grant and RPC. Highest priority. |
| Unit | Vitest (`make test`) | Zod schemas, slug/date helpers, re-review rules |
| End to end | Playwright (`make test-e2e`) | ~6 critical flows on the preview |
| SEO / performance | Lighthouse CI + JSON-LD check | Page budgets (NFR-PERF-7), valid Event markup |
| Runtime | `make preview` / Worker Preview | Proves the code runs on Workers, not just Node |

## Setup

See `docs/setup-accounts.md` (local developer setup at the bottom). Run `make hooks` once so the
gitleaks pre-commit hook blocks secrets.

## Wiki

Edit the wiki in `docs/wiki/` through a pull request. `.github/workflows/wiki.yml` publishes it on merge
and overwrites edits made on GitHub's Wiki tab. The wiki is public: no secrets, names or personal emails.

## Agent instructions (Claude Code and Codex)

- `AGENTS.md` is the single source of truth. Edit it only. Codex reads it directly; `CLAUDE.md`
  just imports it (`@AGENTS.md`) and stays minimal. No symlinks (Windows).
- Leave the `nextjs-agent-rules` block at the end of `AGENTS.md` alone: `next dev` rewrites it.
- Personal preferences stay out of the repo: `CLAUDE.local.md` in the clone (gitignored) or
  `~/.claude/CLAUDE.md` for Claude Code, `~/.codex/AGENTS.md` for Codex.
- Tool-specific config stays in its tool's folder (`.claude/` for Claude Code settings, skills
  and commands); personal overrides go in `.claude/settings.local.json` (gitignored).
