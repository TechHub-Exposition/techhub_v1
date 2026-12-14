# Releases (NFR-MNT-1, ENV-6)

The first production bring-up (`v0.1.0`) and the T1 launch (`v1.0.0`) follow
`docs/runbooks/production-launch.md`. This file covers every release.

## Model

```mermaid
flowchart LR
  PR[PR merged to main] --> S["Staging (dev)<br/>CI + Deploy staging + Workers Builds: techhub-dev"]
  S -->|"Actions > Release<br/>patch / minor / major"| G{Staging green<br/>for this commit?}
  G -- no --> X[Release stops]
  G -- yes --> A[Lead approves production]
  A --> B[Encrypted prod backup] --> M[Migrate techhub-prod] --> D[Deploy techhub] --> T[Tag vX.Y.Z + release notes]
```

| | Staging (beta) | Production (stable) |
|---|---|---|
| URL | `https://techhub-dev.techhub-exposition.workers.dev` | `https://techhub.exposition.lk` |
| Updated | Every merge to `main` | Weekly release, Thursdays |
| Worker | `techhub-dev` (Cloudflare Workers Build, our account) | `techhub` (`release.yml`, Sasi's account) |
| Database | `techhub-dev` (`deploy.yml` "Deploy staging" migrates it) | `techhub-prod` (`release.yml` migrates it) |

Staging is the dev environment: Supabase Free allows two projects, so there is no third one. It
holds test data and is publicly reachable (no Cloudflare Access until a card is added), so it is a
beta for the **team and the OC**, not for the public: no real users' personal data in dev
(`docs/setup-accounts.md` §6).

## Versions

[Semantic versioning](https://semver.org/), tags `vMAJOR.MINOR.PATCH`, computed by the workflow from
the last tag (`scripts/release-version.sh`):

| Bump | When | Example |
|---|---|---|
| `patch` | Fixes only, no new behaviour | `v1.0.0` → `v1.0.1` |
| `minor` | New features (a merged `feat(...)` PR), migrations that add things | `v1.0.1` → `v1.1.0` |
| `major` | A breaking change for users or for the database (dropping a column the old Worker reads) | `v1.1.0` → `v2.0.0` |

- No tag yet: the base is `0.0.0`, so the first release with `minor` is `v0.1.0` (team-only
  bring-up). `v1.0.0`, the public T1 launch, is a `major` from `v0.x`.
- Tags are made by the workflow, only after a successful deploy. Never push a `v*` tag by hand,
  never move, delete or reuse one. A bad release is fixed forward with the next `patch`.
- No release branches and no `-rc` tags: staging is the pre-release.
- `package.json` `version` is not used. The tag is the version.

## Weekly release (Thursday)

1. **Up to Wednesday:** merge what should ship. Every merge goes to staging. Keep `main` releasable
   (unfinished work behind a flag, CONTRIBUTING.md).
2. **Thursday, lead:** check staging. Actions shows `main` green (CI, Deploy staging, and the
   "Workers Builds: techhub-dev" check on the latest commit), and the changes work on
   `techhub-dev` (plus the team's post-merge checks).
3. Pick the bump from the PR titles since the last tag: any `feat` → `minor`; only `fix`, `docs`,
   `chore` → `patch`; breaking → `major`.
4. **Actions > Release > Run workflow**, branch `main`, choose the bump. Or from a terminal with the
   GitHub CLI: `make release BUMP=minor`.
5. The `prepare` job fails unless that exact commit passed staging (`scripts/release-gate.sh`) and
   the prod KV/D1 ids are set. Its summary shows the version, the commits and the migrations.
   **Read every migration line by line** before approving.
6. Approve: the run > **Review deployments** > `production` > Approve.
7. The `deploy` job backs up prod (encrypted artifact `techhub-prod-pre-vX.Y.Z-<time>`, 35 days),
   applies migrations to `techhub-prod`, builds, scans the bundle, checks its size and deploys
   `techhub`. Then `publish` creates the `vX.Y.Z` tag on that commit and the GitHub Release with
   notes generated from the PR titles since the previous tag.
8. Warm the cold cache and check:
   ```sh
   make warm-preview URL=https://techhub.exposition.lk
   ```
   Open `https://techhub.exposition.lk/`, sign in with Google, open an event page.

No Thursday release when nothing user-facing merged. Hotfixes don't wait for Thursday (below).

Every release starts prod's KV cache cold (keys include the build id) and costs KV writes from the
1,000/day shared in Sasi's account, which is another reason to release weekly rather than on every
merge.

## Migrations

Migrations run **before** the new Worker goes live, so for a short time the old Worker runs against
the new schema. A migration that drops or renames something the current Worker reads needs two
releases: first ship code that no longer reads it, then drop it. They have already run on staging
(the dev database) for the same commit, which is what the gate checks.

## If a run fails

| Where | State | What to do |
|---|---|---|
| `prepare` | Nothing changed | Fix what it names (staging red, TODO ids), run Release again |
| `deploy`, before "Apply migrations" | Nothing changed in prod; maybe a backup artifact | Fix, run Release again; it computes the same version |
| `deploy`, after "Apply migrations" | Prod migrated, old Worker still live | Fix forward on `main` (PR), wait for staging, run Release again (same version, since no tag was made). Restore from the pre-release backup only for data loss |
| `publish` | Prod deployed, no tag | Re-run the failed `publish` job from the run page |

The production environment's configuration check names any missing secret or variable.

## Rollback

- **Worker only** (no migration in the release, or the migration is compatible with the old code):
  Cloudflare dashboard (Sasi's account) > Workers & Pages > `techhub` > Deployments > pick the
  previous version > **Rollback**. Then fix forward on `main` and release a `patch`.
- **Migration problem:** migrations don't roll back. Write a new forward migration that fixes it,
  merge, and release a `patch`. Data loss: the `techhub-prod-pre-vX.Y.Z` artifact from that run is
  the state right before the migration (`docs/runbooks/backup-restore.md`).

## Hotfix

`fix/...` branch from `main`, PR, merge, wait for staging, then Release with `patch`, any day.
Whatever else is on `main` ships with it.

## Protecting tags and the production environment

- `production` environment: required reviewer the lead; **Deployment branches and tags: Selected,
  branch `main`** (the Release workflow and Seed import run on `main`). Variables include
  `BACKUP_AGE_RECIPIENT` for the pre-release backup.
- Tag ruleset (free on public repos): Settings > Rules > Rulesets > New tag ruleset, target `v*`,
  restrict creations, updates and deletions; bypass list: the lead and **GitHub Actions** (the
  `publish` job creates the tag). Without the Actions bypass, `publish` fails after a good deploy.
