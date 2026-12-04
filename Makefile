# Techhub task entry points (SRS C-6, NFR-MNT-2). CI calls these same targets.
# Run `make help` for the list.

SHELL := /bin/bash
.DEFAULT_GOAL := help

NPX      := pnpm exec
SUPABASE := $(NPX) supabase

.PHONY: help install hooks dev lint typecheck test test-e2e check \
        db-start db-stop db-reset db-test db-lint db-diff db-types seed-import \
        build build-worker preview deploy-dev deploy-prod worker-size bundle-scan secret-scan cf-typegen clean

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

test-e2e: ## End-to-end tests (Playwright) - not set up yet
	@echo "Playwright is not set up yet (NFR-MNT-4). Add it with the first user journey." && exit 1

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

deploy-prod: ## Deploy the built Worker to PRODUCTION (techhub, env.prod). CI on a v* tag only
	@if [ "$$CI" != "true" ]; then echo "deploy-prod runs from the v* tag pipeline only (SEC-6, ENV-6)."; exit 1; fi
	$(NPX) opennextjs-cloudflare deploy --env prod

worker-size: ## Fail if the Worker bundle nears the Workers Free 3 MiB gzip limit
	@./scripts/worker-size-check.sh

cf-typegen: ## Generate cloudflare-env.d.ts from wrangler.jsonc
	pnpm run cf-typegen

bundle-scan: ## Fail if a server secret or service-role key appears in the client bundle (SEC-5)
	@./scripts/bundle-secret-scan.sh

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

db-diff: ## Show schema drift between local DB and migrations; NAME=xyz writes a new migration
	@if [ -n "$(NAME)" ]; then $(SUPABASE) db diff -f $(NAME); else $(SUPABASE) db diff; fi

db-types: ## Regenerate src/lib/supabase/database.types.ts from the local DB (NFR-MNT-6)
	$(SUPABASE) gen types --lang typescript > src/lib/supabase/database.types.ts

seed-import: ## Import events from a CSV, validated like the form (FR-SEED-2). FILE=... BY=<admin-profile-uuid>
	FILE=$(FILE) BY=$(BY) $(NPX) tsx scripts/seed-import.ts

clean: ## Remove build output
	rm -rf .next .open-next .wrangler
