# Releases (NFR-MNT-1, ENV-6)

The first production bring-up (`v0.1.0`) and the T1 launch (`v1.0.0`) follow
`docs/runbooks/production-launch.md`. This file covers every release.

Production deploys only from a `vX.Y.Z` tag on `main`. There are no release branches: `main` is what
dev runs, and a tag says "this commit of `main` goes to production".

## Versions

[Semantic versioning](https://semver.org/), tags `vMAJOR.MINOR.PATCH`:

| Bump | When | Example |
|---|---|---|
| PATCH | Fixes only, no new behaviour | `v1.0.1` |
| MINOR | New features (a merged `feat(...)` PR), migrations that add things | `v1.1.0` |
| MAJOR | A breaking change for users or for the database (dropping a column the old Worker reads) | `v2.0.0` |

- `v0.1.0`: first production bring-up. The team checks prod, with no announcement yet.
- `v1.0.0`: the public T1 launch.
- Tags are never moved, deleted or reused. If a release is bad, fix forward with the next PATCH.
- No `-rc` tags: the `v*.*.*` trigger would deploy them to production. Dev is the staging
  environment.
- `package.json` `version` is not used for releases. The tag is the version.

## Cut a release (lead)

1. Check that `main` is green in Actions and that dev looks right (`/post-merge-checks` in the team
   notes, plus the change you are shipping).
2. Read the migrations since the last tag line by line (`make release` lists them). Migrations are
   forward-only and run **before** the new Worker goes live, so for a short time the old Worker runs
   against the new schema. A migration that drops or renames something the current Worker reads
   needs two releases: first ship code that no longer reads it, then drop it.
3. Run:
   ```sh
   git checkout main && git pull
   make release VERSION=1.2.0
   ```
   It refuses to run off `main`, on a dirty tree, behind `origin/main`, on an existing tag, or while
   the prod KV/D1 ids are TODO. It prints the commits and migrations going out, asks for `y`, then
   creates an annotated tag and pushes it.
4. GitHub > Actions > **Deploy** > the run for the tag > **Review deployments** > approve
   `production`.
5. The run checks the prod config, applies migrations to `techhub-prod`, builds, scans the bundle,
   checks its size, deploys `techhub` and attaches `techhub.exposition.lk`. Then the `release` job
   creates a GitHub Release with notes generated from the PR titles since the previous tag.
6. Check `https://techhub.exposition.lk/`, sign in with Google, open an event page.

If the deploy job skips with "environment secrets are not configured yet", the `production`
environment is missing `SUPABASE_DB_URL` or `CLOUDFLARE_API_TOKEN`. No GitHub Release is created
for a skipped deploy.

## Rollback

- **Worker only** (no migration in the release, or the migration is compatible with the old code):
  Cloudflare dashboard (Sasi's account) > Workers & Pages > `techhub` > Deployments > pick the
  previous version > **Rollback**. Then fix forward on `main` and cut a PATCH.
- **Migration problem:** migrations don't roll back. Write a new forward migration that fixes it,
  merge, and cut a PATCH. Data loss: `docs/runbooks/backup-restore.md`.

## Hotfix

`fix/...` branch from `main`, PR, merge, `make release` with the next PATCH. Whatever else is on
`main` ships with it, so keep `main` releasable (unfinished work behind a flag, CONTRIBUTING.md).

## Protecting tags

Pushing a `v*` tag starts a production deploy, and the `production` environment's required
reviewer is what stops a stray tag. Also add a tag ruleset once the repo plan allows it (rulesets
are free on public repos): Settings > Rules > Rulesets > New tag ruleset, target `v*`, restrict
creations, updates and deletions, bypass list: the lead.
