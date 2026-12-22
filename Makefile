# Techhub task entry points (SRS C-6, NFR-MNT-2). CI calls these same targets.
# Run `make help` for the list.

SHELL := /bin/bash
.DEFAULT_GOAL := help

NPX      := pnpm exec
SUPABASE := $(NPX) supabase

.PHONY: help install hooks dev lint typecheck test test-e2e e2e-install warm-preview lighthouse check \
        db-start db-stop db-reset db-test db-lint db-security-check db-diff db-types db-restore-test seed-import db-seed-dev backup-storage restore-storage \
        build build-worker preview deploy-dev deploy-prod prod-config-check cf-prod-resources release worker-size bundle-scan cf-usage attack-check secret-scan cf-typegen clean

help: ## List targets
	@awk 'BEGIN {FS = ":.*##"} /^[a-zA-Z0-9_-]+:.*##/ {printf "  \033[33m%-14s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)

install: ## Install dependencies from the lockfile
	pnpm install --frozen-lockfile

hooks: ## Install the gitleaks pre-commit hook (run once per clone)
	git config core.hooksPath scripts/git-hooks

# --- App -----------------------------------------------------------------------------------------

dev: ## Run next dev on http://localhost:3000 (needs .env.local)
	pnpm run dev

lint: ## ESLint, including module boundaries and security rules
	pnpm run lint

typecheck: ## TypeScript strict type check
	pnpm run typecheck

test: ## Unit tests (Vitest)
	pnpm test

test-e2e: ## End-to-end tests (Playwright). Local: reuses or starts `make dev`. E2E_BASE_URL=... for a preview
	$(NPX) playwright test

warm-preview: ## Warm a fresh Worker preview before e2e (#151, Workers Free CPU): make warm-preview URL=https://...
	scripts/warm-preview.sh "$(URL)"

lighthouse: ## Lighthouse CI budgets on a deployed preview (NFR-PERF-7): make lighthouse URL=https://...
	bash scripts/lighthouse.sh "$(URL)"

e2e-install: ## Install the Playwright Chromium build (run once per clone)
	$(NPX) playwright install chromium

check: lint typecheck test ## Everything CI runs that needs no database

build: ## next build
	pnpm run build

build-worker: ## OpenNext build for Cloudflare Workers (.open-next/)
	pnpm run build:worker

preview: ## Build and run the Worker locally in workerd on http://localhost:8787
	pnpm run preview

# Deploys populate the KV/D1 cache, then `wrangler deploy`. Run build-worker first.
# Dev: the git-connected Cloudflare Workers Build runs the same command on every push to main.
deploy-dev: ## Deploy the built Worker to DEV (techhub-dev, top level of wrangler.jsonc)
	$(NPX) opennextjs-cloudflare deploy --env=""

deploy-prod: ## Deploy the built Worker to PRODUCTION (techhub, env.prod). Release workflow only
	@if [ "$$CI" != "true" ]; then echo "deploy-prod runs from the Release workflow only (SEC-6, ENV-6)."; exit 1; fi
	@$(MAKE) --no-print-directory prod-config-check
	$(NPX) opennextjs-cloudflare deploy --env prod

prod-config-check: ## Fail if prod can't deploy: no CLOUDFLARE_ACCOUNT_ID, or env.prod KV/D1 ids still TODO
	@if [ -z "$$CLOUDFLARE_ACCOUNT_ID" ]; then echo "CLOUDFLARE_ACCOUNT_ID (the exposition.lk account) is not set."; exit 1; fi
	@if grep -q 'TODO_PROD_' wrangler.jsonc; then echo "env.prod KV/D1 ids in wrangler.jsonc are still TODO. Run make cf-prod-resources (docs/setup-accounts.md)."; exit 1; fi

worker-size: ## Fail if the Worker bundle nears the Workers Free 3 MiB gzip limit
	@./scripts/worker-size-check.sh

# Production release (docs/runbooks/release.md). Lead only. Starts .github/workflows/release.yml on
# main, same as Actions > Release: staging gate, approval, backup, migrations, deploy, tag + notes.
release: ## Start the Release workflow: make release BUMP=patch|minor|major. Lead only
	@./scripts/release.sh "$(BUMP)"

# One-time: create the prod KV namespace and D1 database in the account that owns exposition.lk.
# Run locally after `pnpm exec wrangler login` as a member of that account. Prints the ids to paste
# into env.prod in wrangler.jsonc. Creating resources is not a deploy; the Worker still ships from CI.
cf-prod-resources: ## Create prod KV + D1 in the exposition.lk account. Needs CLOUDFLARE_ACCOUNT_ID
	@if [ -z "$$CLOUDFLARE_ACCOUNT_ID" ]; then echo "Set CLOUDFLARE_ACCOUNT_ID to the exposition.lk account id first (never ours)."; exit 1; fi
	$(NPX) wrangler kv namespace create techhub-prod-opennext-cache --update-config=false
	$(NPX) wrangler d1 create techhub-prod-tag-cache --location apac --update-config=false

cf-typegen: ## Generate cloudflare-env.d.ts from wrangler.jsonc
	pnpm run cf-typegen

bundle-scan: ## Fail if a server secret or service-role key appears in the client bundle (SEC-5)
	@./scripts/bundle-secret-scan.sh

cf-usage: ## Workers quota use and CPU-limit errors (NFR-COST-4). Needs CF_ANALYTICS_TOKEN, CF_ACCOUNT_ID
	@./scripts/cf-usage-check.sh

attack-check: ## Denied requests / failed sign-ins on prod, last hour (SEC-18). Needs SUPABASE_LOGS_TOKEN, SUPABASE_PROJECT_REF
	@./scripts/supabase-attack-check.sh

secret-scan: ## gitleaks over the working tree (SEC-13); needs gitleaks installed
	gitleaks dir . --redact --no-banner

# --- Database (local Supabase in Docker) ---------------------------------------------------------

db-start: ## Start local Supabase (Postgres, Auth, API)
	$(SUPABASE) start

db-stop: ## Stop local Supabase
	$(SUPABASE) stop

db-reset: ## Recreate the local DB from migrations + seed.sql
	$(SUPABASE) db reset

db-test: ## pgTAP tests in supabase/tests (NFR-MNT-3)
	$(SUPABASE) test db

db-lint: ## Lint the local schema; fails on errors (SEC-1)
	$(SUPABASE) db lint --level warning --fail-on error

# Read-only. Local DB by default; Release runs it against prod with SUPABASE_DB_URL set.
LOCAL_DB_URL := postgresql://postgres:postgres@127.0.0.1:54322/postgres
db-security-check: ## Fail on a public table without RLS, a definer view, an unpinned definer function. SUPABASE_DB_URL=... for prod
	@psql "$${SUPABASE_DB_URL:-$(LOCAL_DB_URL)}" -X -q -f scripts/db-security-check.sql

db-diff: ## Show schema drift between local DB and migrations; NAME=xyz writes a new migration
	@if [ -n "$(NAME)" ]; then $(SUPABASE) db diff -f $(NAME); else $(SUPABASE) db diff; fi

db-types: ## Regenerate src/lib/supabase/database.types.ts from the local DB (NFR-MNT-6)
	$(SUPABASE) gen types --lang typescript > src/lib/supabase/database.types.ts

db-restore-test: ## Restore an encrypted prod backup into the LOCAL DB (NFR-REL-2). FILE=... AGE_IDENTITY=...
	@./scripts/db-restore-test.sh "$(FILE)" "$(AGE_IDENTITY)"

seed-import: ## Import events from a CSV, validated like the form (FR-SEED-2). FILE=... BY=<admin-profile-uuid>
	FILE=$(FILE) BY=$(BY) $(NPX) tsx scripts/seed-import.ts

# --- Shared DEV project (human-run; AGENTS.md rule 10: coding agents never write to dev) ---------
# Applies pending migrations and supabase/seed.sql (synthetic fixtures, FR-SEED-4), then imports
# every seed-data/dev/*.csv (real events, FR-SEED-2) as the seed admin from seed.sql.
# The CLI runs seed.sql once per content hash: later edits to it only refresh the hash and are NOT
# re-applied. The CSV import skips rows whose (title, starts_at) already exist, so re-runs are safe.
# Refuses any SUPABASE_DB_URL that isn't techhub-dev, so it can never seed prod with a fake admin.
DEV_REF    := iwyeyeupaaclvgndlhaw
SEED_ADMIN := 00000000-0000-4000-a000-000000000001

db-seed-dev: ## Seed the shared DEV project (migrations + seed.sql + seed-data/dev/*.csv). Needs dev SUPABASE_DB_URL
	@case "$$SUPABASE_DB_URL" in \
	  postgres*://postgres.$(DEV_REF):*|postgres*://*@db.$(DEV_REF).supabase.co[:/]*) ;; \
	  *) echo "db-seed-dev: SUPABASE_DB_URL must point at techhub-dev ($(DEV_REF)). Refusing."; exit 1 ;; \
	esac
	$(SUPABASE) db push --db-url "$$SUPABASE_DB_URL" --include-seed --dry-run
	@read -r -p "Apply the above to techhub-dev and import seed-data/dev/*.csv? [y/N] " ok; [ "$$ok" = "y" ]
	$(SUPABASE) db push --db-url "$$SUPABASE_DB_URL" --include-seed --yes
	@for f in seed-data/dev/*.csv; do \
	  echo "Importing $$f"; FILE="$$f" BY=$(SEED_ADMIN) $(NPX) tsx scripts/seed-import.ts || exit 1; \
	done

backup-storage: ## Copy event-covers + page-logos into DIR (NFR-REL-3). Needs SUPABASE_DB_URL, SUPABASE_URL
	$(NPX) tsx scripts/backup-storage.ts "$(DIR)"

restore-storage: ## Re-upload a decrypted storage backup from DIR. Human only. Needs SUPABASE_URL, SUPABASE_SECRET_KEY
	$(NPX) tsx scripts/restore-storage.ts "$(DIR)"

clean: ## Remove build output
	rm -rf .next .open-next .wrangler
