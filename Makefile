# One entry point for every task (US-DEV-01). Local runs and CI use the same targets (FR-QG-01).
# The Makefile holds no domain logic, only calls; an error stops the run and is never hidden (D-05).
APP := app
# Make exports command-line variables to every recipe and to every $(shell) call, and expands their values there, so a value
# with $(...) or a backtick would run as a command (issue 1608, measured with GNU make 4.4.1; issue 1636). Every caller value
# is unexported here, before the first $(shell) below: SCREEN (`make one-screen`), FILES (`make gate-plan`) and the values
# of the recipes. A recipe reads the raw copy of a value from the environment ("$$REST_TITLE", "$$RAW_TYPE", set below with
# $(value)), never the $(TITLE) text; a guard tests $(value X). FRESH keeps its name for the tools, see below.
unexport SCREEN FILES PR ISSUE TITLE BODY SHARD RUN RUNS NAME BRANCH TYPE EPIC PRIORITY RELEASE EVENT JOBS MSG VERSION DIR ARGS JOB REASON STORY PART
unexport WRITE APPLY DRY_RUN DEMO_SEED_PROFILE PERF_RUNS ONE_SCREEN_WRITE RELEASE_TAG
ifneq ($(origin FRESH),undefined)
FRESH_GIVEN := yes
endif
unexport FRESH
# Test database (E-01: PostgreSQL in Docker). In CI the workflow starts it with `make ci-db-up`.
# In a worktree (US-DEV-08) .env.worktree supplies its own port; otherwise the fixed port 54329 is used.
-include .env.worktree
# The e2e ports of this worktree (US-DEV-08, issue 1745): the Playwright targets and the Lighthouse runs read E2E_WEB_PORT and
# E2E_API_PORT. A value already in the environment wins. Without .env.worktree (main checkout, CI) nothing is set here.
ifdef PFLANZENDEX_E2E_WEB_PORT
export E2E_WEB_PORT ?= $(PFLANZENDEX_E2E_WEB_PORT)
export E2E_API_PORT ?= $(PFLANZENDEX_E2E_API_PORT)
endif
DB_PORT := $(or $(PFLANZENDEX_TEST_DB_PORT),54329)
DB_CONTAINER := pflanzendex-test-db$(if $(PFLANZENDEX_TEST_DB_PORT),-$(DB_PORT))
export PFLANZENDEX_TEST_DATABASE_URL ?= postgres://postgres:postgres@127.0.0.1:$(DB_PORT)/pflanzendex_test
# Memory cap of the local test database: one per worktree on a small dev box (#1084, starting value, assumption).
# Local only: CI provides its own database service, production uses config/deploy. Override with DB_MEMORY=1g. The recipe
# reads the value from RAW_DB_MEMORY (issue 1636), so the unexport below keeps make from expanding a command-line value.
DB_MEMORY ?= 512m
unexport DB_MEMORY
# The local auth server (Keycloak, mail catcher) is one container set shared by every checkout, so it always runs with
# the main checkout's compose file and app/config/dev/.env, also from a worktree (issue 1187, tools/keycloak/dev-env.mjs).
AUTH_DIR := $(dir $(abspath $(shell git rev-parse --git-common-dir)))$(APP)/config/dev
AUTH_COMPOSE := docker compose -f $(AUTH_DIR)/compose.yaml --env-file $(AUTH_DIR)/.env

.DEFAULT_GOAL := help
.PHONY: device-check device-check-filters ci-pnpm nightly-fixer-plan nightly-fixer-publish help setup dev lint format typecheck test test-changed coverage gates ci ci-gates ci-docs ci-tests ci-tests-base ci-tests-db ci-tests-core ci-tests-tools ci-tests-web ci-tests-web-merge ci-coverage ci-ui worktree worktree-clean claim board issue issue-check issue-sync status-check retro ci-reuse ci-wait merge auto-merge gate-review migration clean clean-ports auth-up-background repo-stats pr db-up ci-db-up ci-db-tune ci-storage-up db-down db-prune db-reset db-seed pokedex-build migrate auth-up auth-state auth-down start stop backup restore-test upgrade-test hooks commitlint secrets workflows image-scan docker-check audit release release-dry-run missing-release news-release skills-check reference-check components-check principles-review spec-check docs-check release-tags-check changelog-check lighthouse lighthouse-signed perf-nightly browsers browsers-webkit gate-browser-image gate-browser-image-background conformance e2e e2e-origin one-screen one-screen-report a11y-routes a11y-routes-report crap duplicates dup layout layout-baseline layout-fix db-indexes squawk unused-report source-drift storybook build-storybook sb-docs sb-test ds-snapshots ds-snapshots-check bundle-report health-report playwright-version one-screen-merge a11y-routes-merge ui-gates ui-gates-seed ui-weights pr-state issue-read pr-text issue-comment owner-merge-label gate-plan gate-log gate-allow project-status project-status-close deploy-test-decide deploy-test-order deploy-test-comment run-jobs conflicts test-files format-check board-item heavy-lock heavy quarantine ci-quarantine ci-quarantine-ui nightly-a11y-check touched-screens touched-specs e2e-compare a11y-warning-report sheet-register

# Pull request and issue reads and writes over REST (US-DEV-13): plain targets, so the permission rules can allow them without
# `gh api`, which stays out of the allow list. Code: app/tools/workflow/actions/issue/rest-cli.mjs.
# The inputs travel in the environment as the raw command-line values ($(value) skips make's expansion), and no user text is
# written into a recipe: a backtick, $(...) or a quote in a title, number or path is data, never a shell command (US-DEV-13).
export REST_PR := $(value PR)
export REST_ISSUE := $(value ISSUE)
export REST_RUN := $(value RUN)
export REST_TITLE := $(value TITLE)
export REST_BODY := $(value BODY)
# The other caller values of the recipes, raw the same way (issue 1636); the tools get them as arguments, as before. The
# body file is made absolute here, before the recipe changes into app/, from the directory of make.
export RAW_BODY_FILE := $(abspath $(value BODY))
export RAW_BRANCH := $(value BRANCH)
export RAW_DB_MEMORY := $(value DB_MEMORY)
export RAW_DEMO_SEED_PROFILE := $(value DEMO_SEED_PROFILE)
export RAW_DIR := $(value DIR)
export RAW_ARGS := $(value ARGS)
export RAW_EPIC := $(value EPIC)
export RAW_EVENT := $(value EVENT)
export RAW_FILES := $(value FILES)
export RAW_JOBS := $(value JOBS)
export RAW_JOB := $(value JOB)
export RAW_MSG := $(value MSG)
export RAW_NAME := $(value NAME)
export RAW_PART := $(value PART)
export RAW_PERF_RUNS := $(value PERF_RUNS)
export RAW_PRIORITY := $(value PRIORITY)
export RAW_RELEASE := $(value RELEASE)
export RAW_RELEASE_TAG := $(value RELEASE_TAG)
export RAW_REASON := $(value REASON)
export RAW_SHARD := $(value SHARD)
# STORY of `make sb-test` reaches its recipe raw, as RAW_STORY (issue 2523); the recipe checks it before anything starts.
export RAW_STORY := $(value STORY)
export RAW_RUNS := $(value RUNS)
export RAW_TYPE := $(value TYPE)
export RAW_VERSION := $(value VERSION)
# RUN of `make heavy` (the command that runs under the heavy lock) reaches tools/lint/heavy-lock.run.sh raw, as RAW_RUN (issue 2370).
# REST_RUN keeps its meaning, the run id of run-jobs.
export RAW_RUN := $(value RUN)
# SCREEN=<id> of `make one-screen` reaches the e2e spec as ONE_SCREEN_ONLY, raw like the REST_ values (issue 1608).
export ONE_SCREEN_ONLY := $(value SCREEN)
# UI_SCREENS, ONE_SCREEN_SIZES and A11Y_ROUTES_MEDIA (US-QG-02, issue 2666) are read by the specs from the environment: CI sets them on
# the steps, a developer on the command line. Unexported, they reach their recipes raw as RAW_*, so no value is expanded by make.
unexport UI_SCREENS ONE_SCREEN_SIZES A11Y_ROUTES_MEDIA
export RAW_UI_SCREENS := $(value UI_SCREENS)
export RAW_ONE_SCREEN_SIZES := $(value ONE_SCREEN_SIZES)
export RAW_A11Y_ROUTES_MEDIA := $(value A11Y_ROUTES_MEDIA)
# E2E_SPECS (the spec paths that the pull-request selection names, US-QG-02 issue 2289) reaches the recipe of e2e raw, as RAW_E2E_SPECS;
# the recipe checks each path before it runs anything. Unexported, no child process sees the raw value.
unexport E2E_SPECS
export RAW_E2E_SPECS := $(value E2E_SPECS)
# FRESH=1 reaches `pnpm run gates` as an environment variable (issue 1608). Unset, it stays unset: an exported empty FRESH
# would count as set and never let a green result skip a run. Given (FRESH= too), it reaches the environment as typed, which
# counts as set and runs every step: the safe side. `override export` exports the raw value (issue 1636): a plain assignment
# is ignored for a command-line variable, and the export would then expand it.
ifdef FRESH_GIVEN
override export FRESH := $(value FRESH)
endif
# FILES of `make gate-plan` reach the command raw, like the REST_ values; the unexport of FILES above keeps make from expanding
# them (issue 1608, US-QG-07).
export GATE_PLAN_FILES := $(value FILES)
# One heavy job at a time (US-DEV-08, issue 1745; `make heavy-lock`, tools/lint/heavy-lock.sh). The owner is the make process
# that runs the goal: the parent of the shell that make starts here. A sub-make inherits the owner of the outer make, so a heavy
# target nested in `make ci` finds the lock as its own and does not wait for itself. The goals travel raw, as the values above.
ifndef PFLANZENDEX_HEAVY_OWNER
export PFLANZENDEX_HEAVY_OWNER := $(shell echo $$PPID)
endif
export PFLANZENDEX_HEAVY_TARGET := $(MAKECMDGOALS)

pr-state: ## Read a PR over REST (PR=<n>): title, state, draft, merged, head, base, auto-merge and the latest check runs of the head (US-DEV-13)
	node $(APP)/tools/workflow/actions/issue/rest-cli.mjs pr-state

issue-read: ## Read an issue over REST (ISSUE=<n>): title, state, labels, assignees and body (US-DEV-13)
	node $(APP)/tools/workflow/actions/issue/rest-cli.mjs issue-read

pr-text: ## Set the title (TITLE="…", optional) and the body (BODY=<file>) of a PR over REST (PR=<n>); refuses a missing or empty body file (US-DEV-13)
	node $(APP)/tools/workflow/actions/issue/rest-cli.mjs pr-text

owner-merge-label: ## Set or remove the label owner-merge of a PR (PR=<n>): set when it changes a gate file (make merge refuses it), removed otherwise (CI: owner-merge-label.yml, US-DEV-13, issue 1774)
	node $(APP)/tools/check/docs/agents/pr/owner-merge-label.mjs

issue-comment: ## Add a comment to an issue over REST (ISSUE=<n> BODY=<file>); refuses a missing or empty body file (US-DEV-13)
	node $(APP)/tools/workflow/actions/issue/rest-cli.mjs issue-comment

# The quarantine of a red CI job (US-QG-06): one entry in app/config/gates/baselines/quarantine-baseline.json, read by ci-status and by
# `make ci-wait` through app/tools/workflow/actions/ci-reuse/verdict/quarantine-cli.mjs. The inputs reach the script raw
# (RAW_JOB, REST_ISSUE, RAW_REASON); the script refuses a job that ci.yml does not define, an issue that is not a number and
# an empty reason, and writes nothing then. The growth of the list is merged by the owner.
quarantine: ## Quarantines one red CI job (JOB=<job> ISSUE=<n> REASON="…"): it reports and blocks no PR; the owner merges the list (US-QG-06)
	node $(APP)/tools/workflow/actions/ci-reuse/verdict/quarantine-cli.mjs add

# The two CI calls of the list (US-QG-06), so that ci.yml calls make as every other job does (FR-QG-01). ci-quarantine reads the
# needs of ci-status from NEEDS_JSON and fails on a red job the list does not name; ci-quarantine-ui answers the job `results`
# for the job ui-shard, from UI_SHARD: exit 0 only for a listed job with a red result. Both are CI only.
ci-quarantine: ## CI only (US-QG-06): ci-status judges the needs in NEEDS_JSON; a red job the quarantine list names is report only
	node $(APP)/tools/workflow/actions/ci-reuse/verdict/quarantine-cli.mjs status

ci-quarantine-ui: ## CI only (US-QG-06): exit 0 when the job ui-shard is quarantined with the red result UI_SHARD, else 1 (the results job)
	node $(APP)/tools/workflow/actions/ci-reuse/verdict/quarantine-cli.mjs quarantined ui-shard "$$UI_SHARD"

# Five read-only targets for agents (US-DEV-13, issue 1716), fixed so that .claude/settings.json can allow each one. Code:
# app/tools/dev/agent/read-only/read-only-cli.mjs. Each value reaches the script only as its raw environment variable (REST_RUN,
# REST_PR, REST_ISSUE, RAW_FILES), and the script checks it before any call: a `;`, `$(...)`, a backtick, a quote, a space
# where none is allowed or a leading dash is refused with exit 2, never run.
run-jobs: ## Name, status, conclusion and URL of each job of one workflow run (RUN=<id>, REST, read-only; US-DEV-13, issue 1716)
	node $(APP)/tools/dev/agent/read-only/read-only-cli.mjs run-jobs

conflicts: ## Whether the PR head (PR=<n>) merges into origin/dev, else the conflicting files; exit 1 on a conflict; writes no branch or commit (US-DEV-13, issue 1716)
	node $(APP)/tools/dev/agent/read-only/read-only-cli.mjs conflicts

test-files: ## vitest on the test files FILES="<paths under app/>" in the package each belongs to, node --test for tool tests (US-DEV-13, issue 1716)
	node $(APP)/tools/dev/agent/read-only/read-only-cli.mjs test-files

format-check: ## Prettier --check with the repo config on FILES="<paths under app/, docs/, tools/ or .claude/>"; writes nothing (US-DEV-13, issue 1716)
	node $(APP)/tools/dev/agent/read-only/read-only-cli.mjs format-check

board-item: ## Status, Typ, Epic, Priority and Release of one issue on the project board (ISSUE=<n>, one read-only GraphQL query; US-DEV-13, issue 1716)
	node $(APP)/tools/dev/agent/read-only/read-only-cli.mjs board-item

help: ## List all targets with a one-line description
	@grep -hE '^[a-z0-9][a-z0-9-]*:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-20s %s\n", $$1, $$2}'

# node_modules that already match pnpm-lock.yaml (the check-deps stamp) are kept: in CI they come from the
# node_modules cache (issue 1123, measured saving 30-50 s per job). FRESH=1 always reinstalls.
setup: ## Install dependencies (pnpm install --frozen-lockfile, or pnpm install without a lock file); skipped when node_modules matches the lock file (FRESH=1 forces)
	cd $(APP) && if [ -z "$$FRESH" ] && [ -f pnpm-lock.yaml ] && node tools/check/delivery/supply/check-deps.mjs 2>/dev/null; then \
	  echo "setup: node_modules matches pnpm-lock.yaml, pnpm install --frozen-lockfile skipped (FRESH=1 reinstalls)"; \
	elif [ -f pnpm-lock.yaml ]; then pnpm install --frozen-lockfile; else pnpm install; fi
	cd $(APP) && node tools/check/delivery/supply/check-deps.mjs --stamp
	$(if $(CI),,$(MAKE) hooks)

hooks: ## Enable the git hooks in .githooks/ (commit-msg, pre-commit, pre-push, hints)
	git config core.hooksPath .githooks

commitlint: ## Check a commit message or PR title (MSG="feat(pha): …"), QG-C1
	@# MSG reaches the shell as the raw environment variable RAW_MSG, never through a make expansion of MSG: PR titles are untrusted input.
	@test -n "$$RAW_MSG" || { echo 'usage: make commitlint MSG="feat(pha): …"' >&2; exit 2; }
	@cd $(APP) && printf '%s\n' "$$RAW_MSG" | pnpm exec commitlint --config config/project/commitlint.config.js

changelog-check: ## PR changelog gate (QG-U3); env PR_TITLE, PR_BODY, PR_BASE_SHA, PR_BASE_REF
	@cd $(APP) && pnpm run --silent changelog

dev: ## Start API and web locally
	cd $(APP) && pnpm run dev

lint: ## ESLint (file length, complexity, type rules)
	cd $(APP) && pnpm run lint

format: ## Apply Prettier formatting
	cd $(APP) && pnpm run format

typecheck: ## Strict TypeScript in all packages
	cd $(APP) && pnpm run typecheck

docs-check: ## Lint markdown and check relative links (QG-U2)
	cd $(APP) && pnpm run docs

# The test database is throwaway: db-reset rebuilds it, so durability does not matter. Every start runs it with fsync,
# synchronous_commit and full_page_writes off (issue 1636, owner decision 2026-11-07). Measured on the btrfs volume of the
# Docker host: DROP DATABASE forced a checkpoint that took 18-19 s, up to 12 s of it the disk sync, past the 10 s limit of the
# afterAll hook of the API suite. With the three settings off a checkpoint takes 0.1 s and the API suite 31 s instead of 46-65 s.
# The settings are applied after every start, so a container that `docker start` reuses gets them too: ALTER SYSTEM writes
# postgresql.auto.conf, and all three are reloadable (no restart). CI does not call this target; its jobs with a
# database call `ci-db-up` right after checkout (issue 3383) and then `ci-db-tune`, which sets the same three (issue 1698).
db-up: ## Start the test database (PostgreSQL 19 in Docker) unless it is running; fsync, synchronous_commit and full_page_writes off on every start (issue 1636)
	@docker start $(DB_CONTAINER) >/dev/null 2>&1 || docker run -d --name $(DB_CONTAINER) --memory "$$RAW_DB_MEMORY" --label "pflanzendex.worktree=$(CURDIR)" \
		-e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=pflanzendex_test -p 127.0.0.1:$(DB_PORT):5432 postgres:19.0-alpine3.25@sha256:6b82e2d3451fb17269ec8993e3aaad8e02f8d729c8c207a0a3cb83a3e938b6b8 >/dev/null
	@until docker exec $(DB_CONTAINER) pg_isready -q -h 127.0.0.1 -d pflanzendex_test; do sleep 1; done
	@docker exec $(DB_CONTAINER) psql -U postgres -q -v ON_ERROR_STOP=1 -c "alter system set fsync = off" -c "alter system set synchronous_commit = off" -c "alter system set full_page_writes = off" -c "select pg_reload_conf()" >/dev/null

# CI only (issue 3383), instead of a `services:` container, whose image GitHub pulls from Docker Hub in every job without a
# fallback: the pinned Postgres comes from the GHCR mirror (GATE_IMAGE_MIRROR) first, then from Docker Hub with timeout and retry.
ci-db-up: ## CI only (US-QG-02, issue 3383): starts the Postgres of a CI job (image from the GHCR mirror first, Docker Hub as the fallback) and returns when it answers
	@cd $(APP) && node tools/workflow/worktree/ci-database.mjs $(DB_PORT)

# CI only (issue 1698). The database container is found by its published port: the runner may have no psql, and right after
# checkout there is no node_modules, so the recipe uses docker alone. It fails unless exactly one container publishes the port.
ci-db-tune: ## CI only (US-QG-02, issue 1698): the Postgres of a CI job (ci-db-up) runs with fsync, synchronous_commit and full_page_writes off, as db-up does locally (issue 1636); the database is throwaway; fails when the database refuses
	@set -- $$(docker ps -q --filter publish=$(DB_PORT)); [ $$# -eq 1 ] || { echo "ci-db-tune: expected one container that publishes port $(DB_PORT), found $$#" >&2; exit 1; }; id=$$1; \
	docker exec "$$id" psql -U postgres -q -v ON_ERROR_STOP=1 -c "alter system set fsync = off" -c "alter system set synchronous_commit = off" -c "alter system set full_page_writes = off" -c "select pg_reload_conf()" >/dev/null && n=0 && \
	while [ "$$(docker exec "$$id" psql -U postgres -tAc "show fsync")" != off ]; do n=$$((n + 1)); [ $$n -lt 10 ] || { echo "ci-db-tune: the database does not report fsync off after $$n checks" >&2; exit 1; }; sleep 0.2; done && \
	echo "ci-db-tune: fsync, synchronous_commit and full_page_writes off"

ci-storage-up: ## CI only (TE-05, issue 1630): starts MinIO for the S3 adapter tests (pinned image, GHCR mirror first), waits until it answers and passes its S3_* settings with a random password to the next steps
	@cd $(APP) && node tools/workflow/worktree/ci-storage.mjs 19000

db-down: ## Remove the test database with its data (the volume too), so the next db-up starts empty
	-docker rm -f -v $(DB_CONTAINER)

# Removes the test databases of worktrees that no longer exist (US-DEV-08, issue 2396): the tool keeps the main checkout's and
# every live worktree's, and matches a container without the label by its port. Run it after removing a worktree; db-down
# there removes that worktree's own database.
db-prune: ## Remove the test databases of worktrees that no longer exist (label pflanzendex.worktree, or the port of old containers); the main checkout's and live worktrees' stay; DRY_RUN=1 only prints (US-DEV-08, issue 2396)
	cd $(APP) && $(if $(value DRY_RUN),DRY_RUN=1 )node tools/workflow/worktree/local-database.prune.mjs

# The local-only targets below change the test database of this worktree and nothing else: each runs
# tools/workflow/worktree/local-database.mjs first, which refuses a DATABASE_URL that is not this database (US-DEV-01).
db-reset: ## Remove the test database of this worktree with its data and migrate a fresh one (local only, refuses any other DATABASE_URL; US-DEV-01)
	cd $(APP) && node tools/workflow/worktree/local-database.mjs $(PFLANZENDEX_TEST_DATABASE_URL)
	$(MAKE) db-down
	$(MAKE) db-up
	$(MAKE) migrate

db-seed: ## Seed the demo accounts test, test2 and test3 into the test database of this worktree (DEMO_SEED_PROFILE=base or states; local only, starts the sign-in service and the database; US-DEV-01)
	cd $(APP) && node tools/workflow/worktree/local-database.mjs $(PFLANZENDEX_TEST_DATABASE_URL)
	$(if $(CI),,$(MAKE) db-up)
	$(MAKE) auth-up
	$(MAKE) migrate
	cd $(APP) && PFLANZENDEX_ENV=local DEMO_SEED_PROFILE="$${RAW_DEMO_SEED_PROFILE:-base}" pnpm --filter @pflanzendex/api run seed:demo

pokedex-build: ## Run the taxonomy build once on the test database of this worktree (US-POK-03); DRY_RUN=1 compares with the stored tree and sends no request, otherwise it asks OpenTree, Wikidata, Wikipedia and GBIF (needs network)
	cd $(APP) && node tools/workflow/worktree/local-database.mjs $(PFLANZENDEX_TEST_DATABASE_URL)
	$(if $(CI),,$(MAKE) db-up)
	$(MAKE) migrate
	cd $(APP) && pnpm --filter @pflanzendex/api run taxonomy:build $(if $(value DRY_RUN),--dry-run)

migrate: ## Apply migrations (DATABASE_URL, otherwise the test database)
	cd $(APP) && pnpm --filter @pflanzendex/db run migrate

migration: ## New migration with the next free number, seen from origin/dev and all open PRs (NAME=<module>_<short_name>, issue #831)
	cd $(APP) && node tools/workflow/claim/migration/new-migration.mjs "$$RAW_NAME"

auth-up: ## Start the shared auth server (Keycloak) and mail catcher; admin password in the main checkout's app/config/dev/.env (not in the repo, only the main checkout creates it; refuses on a password mismatch)
	cd $(APP) && $(if $(CI),flock "$${RUNNER_TEMP:-/tmp}/pflanzendex-auth-up.lock" ,)node tools/keycloak/auth-up.mjs
	@for i in $$(seq 120); do curl -sf http://localhost:18081/realms/pflanzendex/.well-known/openid-configuration >/dev/null && break; sleep 1; done; curl -sf http://localhost:18081/realms/pflanzendex/.well-known/openid-configuration >/dev/null || { echo "Keycloak is not responding"; exit 1; }
	@echo "Keycloak: http://localhost:18081 (realm pflanzendex), mail: http://localhost:18025"

# US-QG-01 (issue 1667): in CI, `auth-up` runs under one lock, so the background start below and the `auth-up` of a later
# target never run `docker compose up` at the same time; whichever comes second waits, then finds the stack running.
auth-up-background: ## CI only (US-QG-01, issue 1667): starts `make auth-up` in the background and returns at once, so the pull and the boot of Keycloak overlap the setup of the job; a later `make auth-up` waits for it on its lock; the output goes to $$RUNNER_TEMP/pflanzendex-auth-up-background.log
	@log="$${RUNNER_TEMP:-/tmp}/pflanzendex-auth-up-background.log"; nohup sh -c 'date -u +"start %T"; $(MAKE) --no-print-directory auth-up; echo "exit $$? at $$(date -u +%T)"' > "$$log" 2>&1 < /dev/null & echo "auth-up runs in the background, log: $$log"

# US-QG-02 (issue 3307): Keycloak starts fresh, its state is saved, and a second container proves that it starts from the state.
auth-state: ## CI only (US-QG-02, issue 3307): saves the state of a started Keycloak (built server, tables with the realm) to KC_STATE_DIR, then starts a new one from it and fails unless its admin can sign in; `make auth-up` with KC_STATE_DIR starts from it, without a usable state as before
	$(if $(CI),,$(error auth-state: CI only, it removes the shared Keycloak))$(if $(KC_STATE_DIR),,$(error auth-state: KC_STATE_DIR is empty))
	$(MAKE) --no-print-directory auth-up KC_STATE_DIR=
	cd $(APP) && node tools/keycloak/auth-state.mjs save "$$KC_STATE_DIR"
	$(MAKE) --no-print-directory auth-down
	$(MAKE) --no-print-directory auth-up
	cd $(APP) && node tools/keycloak/auth-state.mjs check "$$KC_STATE_DIR"

auth-down: ## Remove the auth server and mail catcher
	-$(AUTH_COMPOSE) down -v

start: auth-up db-up ## Start everything for local work: auth server, database, API and web; prints URLs and test accounts
	@for i in $$(seq 60); do curl -sf http://localhost:18081/realms/pflanzendex/.well-known/openid-configuration >/dev/null && docker exec $(DB_CONTAINER) pg_isready -q -d pflanzendex_test && break; sleep 2; done; curl -sf http://localhost:18081/realms/pflanzendex/.well-known/openid-configuration >/dev/null && docker exec $(DB_CONTAINER) pg_isready -q -d pflanzendex_test || { echo "Keycloak or the database is not responding"; exit 1; }
	@echo "Web: http://localhost:$(or $(PFLANZENDEX_DEV_WEB_PORT),5173)  API: http://localhost:$(or $(PFLANZENDEX_DEV_API_PORT),3000)  Keycloak: http://localhost:18081  Mail: http://localhost:18025"
	@echo "Test accounts (dev realm): test, test2, test3 - password testtest12 (see docs/guides/reference/app.md)"
	$(MAKE) dev

stop: ## Stop the local auth server, mail catcher and database containers (data is kept)
	-$(AUTH_COMPOSE) stop
	-docker stop $(DB_CONTAINER)

test: $(if $(CI),,db-up) ## Unit and database tests of all packages and check scripts
	cd $(APP) && pnpm run test

test-changed: ## Partial run: the unit and database tests that the changes against origin/dev reach; make test or CI decides (US-QG-02, issue 3313)
	node $(APP)/tools/dev/test-changed/test-changed-cli.mjs

coverage: $(if $(CI),,db-up) ## Run all tests with coverage, then the ratchet check (thresholds: app/config/gates/coverage-thresholds.json)
	cd $(APP) && pnpm run coverage

browsers: ## Install the host Chromium that Playwright uses (e2e, lighthouse, conformance run, and the UI gates with UI_GATES_HOST=1, informational only); CI: the system packages and the download are time-limited and retried once (US-QG-01)
	cd $(APP) && $(if $(CI),sh ../tools/lighthouse/install-browsers.sh,pnpm exec playwright install chromium)

browsers-webkit: ## Install Playwright's WebKit build for the device check with ENGINE=webkit (US-DEV-01, issue 2911); in CI also its system libraries
	cd $(APP)/packages/e2e && pnpm exec playwright install $(if $(CI),--with-deps,) webkit

# The browser of the UI gates runs in the pinned Playwright container (US-QG-01, issue 2429; ADR 0010). This target pulls its image
# when it is missing, as a prerequisite of one-screen, a11y-routes and ui-gates: under make -j it pulls next to the seed. `--image`
# starts no container; UI_GATES_HOST=1 (the host Chromium) needs no image and gets `browsers` instead.
gate-browser-image: ## Pulls the pinned Playwright image of the UI gates when it is missing (the browser of one-screen, a11y-routes and ui-gates; US-QG-01, issue 2429; needs Docker)
	cd $(APP) && $(if $(CI),flock "$${RUNNER_TEMP:-/tmp}/pflanzendex-gate-image.lock" ,)node tools/workflow/worktree/dev-servers.gate-browser.mjs --image

# CI only (US-QG-01, issue 2896): starts the pull of the pinned Playwright image in the background and returns at once, so it
# overlaps the setup of the job; the `gate-browser-image` of `make ui-gates` waits for it on one lock. The pull tries the GHCR mirror
# (GATE_IMAGE_MIRROR), has its own timeout and one retry, and a failure ends with "image pull failed" (tools/workflow/worktree/image-pull.mjs).
gate-browser-image-background: ## CI only (US-QG-01, issue 2896): starts `make gate-browser-image` in the background and returns at once; the output goes to $$RUNNER_TEMP/pflanzendex-gate-image-background.log
	@log="$${RUNNER_TEMP:-/tmp}/pflanzendex-gate-image-background.log"; nohup sh -c 'date -u +"start %T"; $(MAKE) --no-print-directory gate-browser-image; echo "exit $$? at $$(date -u +%T)"' > "$$log" 2>&1 < /dev/null & echo "gate-browser-image runs in the background, log: $$log"

playwright-version: ## Print the installed version of Playwright (the key of the CI cache of the browser's system packages, US-QG-01)
	@cd $(APP) && node -p "require('./node_modules/@playwright/test/package.json').version"

conformance: ## Component conformance over all stories: axe, 44 px targets, focus, overlays; light and dark, 360 px; 8 pages at once, CONFORMANCE_PAGES=<n> overrides (QG-U5, FR-QG-09; needs `make browsers`; report only until it is switched to blocking)
	cd $(APP) && pnpm run conformance

ds-snapshots-check: ## Visual regression in the pinned Playwright container: components/ui stories (360 px, .storybook/snapshots) and page stories (5 sizes, .storybook/page-snapshots), light and dark; also runs its self-test (QG-U5, US-QS-07, FR-QG-27; needs Docker); SHARD=<i>/<n> runs one part: the last is the self-test, the others share the pictures (CI, US-QG-02)
	cd $(APP) && if [ -z "$$RAW_SHARD" ]; then pnpm run ds-snapshots; else DS_SNAPSHOTS_SHARD="$$RAW_SHARD" node tools/check/code/conformance/ds-snapshots.mjs; fi

ds-snapshots: ## Rewrite the baselines of the ui stories and of the page stories that changed: only pictures that fail the comparison or are missing are written, stale ones are removed (pinned Playwright container, needs Docker; issue 2641); review the images, then commit them (QG-U5, US-QS-07, FR-QG-27)
	cd $(APP) && pnpm run ds-snapshots:update

# One heavy job at a time (US-DEV-08, issue 1745): the first prerequisite of every heavy target, so the lock is taken before
# anything heavy starts. The recipe reads its values from the environment (exported at the top), so no value reaches the shell
# through make. CI is skipped: each CI job is its own machine.
heavy-lock: ## Take the machine-wide lock for one heavy job (UI gates, Lighthouse, e2e, make ci) or wait for the job that holds it; released when the owning make ends (US-DEV-08, issue 1745; HEAVY_LOCK_WAIT=<s>)
	$(if $(CI),,@tools/lint/heavy-lock.sh "$$PFLANZENDEX_HEAVY_OWNER" "$$PFLANZENDEX_HEAVY_TARGET")

# `make heavy RUN="<command>"` (US-DEV-08, issue 2370): the command runs under the lock, around that one command only. The lock
# is the prerequisite, so an empty RUN is refused before the lock is taken: the $(error) guard runs when make reads the goal, as
# the SCREEN guards of one-screen do. The recipe starts tools/lint/heavy-lock.run.sh, which runs RAW_RUN in its own process group and
# exits with the command's exit code; make then exits with 2 and prints "Error <code>" (a failing recipe always gives 2).
heavy: heavy-lock $(if $(filter heavy,$(MAKECMDGOALS)),$(if $(strip $(value RUN)),,$(error heavy: RUN is empty, use make heavy RUN="<command>", for example make heavy RUN="pnpm run test:tools"))) ## Runs RUN="<command>" under the heavy lock, released when the command ends; refused without RUN (US-DEV-08, issue 2370; CI runs the command without the lock)
	tools/lint/heavy-lock.run.sh "$$PFLANZENDEX_HEAVY_OWNER"

e2e-origin: $(if $(PFLANZENDEX_E2E_WEB_PORT),auth-up) ## Allow the e2e web port of this worktree as redirect origin at the shared Keycloak, after auth-up also under -j; no-op without one (US-DEV-08, issue 1745)
ifdef PFLANZENDEX_E2E_WEB_PORT
	cd $(APP) && node tools/keycloak/web-port.mjs $(E2E_WEB_PORT)
endif

e2e: heavy-lock $(if $(CI),,db-up) auth-up e2e-origin migrate browsers ## End-to-end tests with Playwright, mobile + desktop, axe blocks on serious/critical (QG-T3, QG-U1; needs Docker); SHARD=<i>/<n> runs one shard of the set; E2E_SPECS (CI) runs only the given spec paths of the e2e package (US-QG-02, issue 2289)
	cd $(APP) && set -f && set -- $$RAW_E2E_SPECS && set +f && for spec in "$$@"; do case "$$spec" in ''|*[!A-Za-z0-9_./-]*) echo "make e2e: E2E_SPECS takes spec paths of the e2e package, got '$$spec'" >&2; exit 2 ;; esac; done && case "$$RAW_SHARD" in *[!0-9/]*) echo "make e2e: SHARD takes i/n, got '$$RAW_SHARD'" >&2; exit 2 ;; esac && if [ -n "$$RAW_SHARD" ]; then set -- --shard="$$RAW_SHARD" "$$@"; fi && pnpm run e2e "$$@"

one-screen: heavy-lock $(if $(and $(value SCREEN),$(value SHARD),$(filter one-screen,$(MAKECMDGOALS))),$(error one-screen: SCREEN cannot be combined with SHARD: one screen is a partial run, not a shard of the gate)) $(if $(and $(value SCREEN),$(filter 1,$(value ONE_SCREEN_WRITE)),$(filter one-screen,$(MAKECMDGOALS))),$(error one-screen: SCREEN cannot be combined with ONE_SCREEN_WRITE=1: a partial run never rewrites the baseline)) $(if $(CI),,db-up) auth-up e2e-origin migrate $(if $(UI_GATES_HOST),browsers,gate-browser-image) ## Every view and layer keeps its frame at every size (QG-U8, US-QS-15, DS-58, issue 2417): the page never scrolls and only elements marked `data-scroll-region` scroll; the title and the primary action stay in the window at load and while a region scrolls; sideways scroll only inside an element marked `data-scroll-x` (table, cards, chips, tabs; row at 200 % text); no Pager at any size; 1920 px width cap at 2560; seeds the demo (DEMO_SEED_PROFILE=states); TAXONOMY_BUILD=off keeps foreign servers out (the states seed brings a Pokédex tree fixture, issue 1164; local runs reset the taxon tree to the fixture CI uses, issue 2488); UI_SCREENS=<ids> measures the selected screens only (US-QG-02, issue 2666; empty: every screen), ONE_SCREEN_SIZES=all|gate|text200 measures the sizes of that set (default all; a write refuses any other set), ONE_SCREEN_WORKERS=<n>, SHARD=<i>/<n> runs the screens of shard i of n (the split of the register, US-QG-01), SCREEN=<id> measures one screen only (issue 1608; refused with SHARD or ONE_SCREEN_WRITE=1, before anything starts), `pnpm run one-screen:write` rewrites the baseline; the browser runs in the pinned Playwright container (US-QG-01, issue 2429; `UI_GATES_HOST=1` runs the host Chromium: informational, not the gate); needs Docker
	cd $(APP) && PFLANZENDEX_ENV=local DEMO_SEED_PROFILE=states DEMO_TAXON_FIXTURE=$(if $(CI),,reset) pnpm --filter @pflanzendex/api run seed:demo
	cd $(APP) && TAXONOMY_BUILD=off UI_SCREENS="$$RAW_UI_SCREENS" ONE_SCREEN_SIZES="$$RAW_ONE_SCREEN_SIZES" ONE_SCREEN_SHARD="$$RAW_SHARD" pnpm run one-screen

one-screen-report: ## The page/inner table of the last `make one-screen` run as Markdown (job summary); report only, never fails (QG-U8)
	@cat $(APP)/packages/e2e/one-screen-report/report.md 2>/dev/null || echo "No one-screen report: run make one-screen first."

one-screen-merge: ## CI only: merges the shard reports of one-screen (app/packages/e2e/one-screen-shards) into the report of the whole run; fails unless every screen and size was measured exactly once (US-QG-01)
	cd $(APP) && UI_SCREENS="$$RAW_UI_SCREENS" ONE_SCREEN_SIZES="$$RAW_ONE_SCREEN_SIZES" pnpm --silent --filter @pflanzendex/e2e run merge-shards one-screen one-screen-shards

a11y-routes: heavy-lock $(if $(CI),,db-up) auth-up e2e-origin migrate $(if $(UI_GATES_HOST),browsers,gate-browser-image) ## axe and keyboard walk over every view and layer at 390x844 and 1920x1080 (QG-U7, FR-QG-24); seeds the demo (DEMO_SEED_PROFILE=states); TAXONOMY_BUILD=off keeps foreign servers out; local runs reset the taxon tree to the fixture CI uses, issue 2488; UI_SCREENS=<ids> measures the selected screens only (US-QG-02, issue 2666; empty: every screen), A11Y_ROUTES_MEDIA=forced-colors|reduced-motion runs the warning run (its findings are recorded, never compared with the baseline, never written), A11Y_ROUTES_WORKERS=<n>, SHARD=<i>/<n> runs the screens of shard i of n (the split of the register, US-QG-01), `pnpm run a11y-routes:write` rewrites the baseline, `pnpm run a11y-routes:baseline <results.json>` builds it from a CI artifact; the browser runs in the pinned Playwright container (US-QG-01, issue 2429; `UI_GATES_HOST=1` runs the host Chromium: informational, not the gate); needs Docker
	cd $(APP) && PFLANZENDEX_ENV=local DEMO_SEED_PROFILE=states DEMO_TAXON_FIXTURE=$(if $(CI),,reset) pnpm --filter @pflanzendex/api run seed:demo
	cd $(APP) && TAXONOMY_BUILD=off UI_SCREENS="$$RAW_UI_SCREENS" A11Y_ROUTES_MEDIA="$$RAW_A11Y_ROUTES_MEDIA" A11Y_ROUTES_SHARD="$$RAW_SHARD" pnpm run a11y-routes

ui-gates-seed: $(if $(CI),,db-up) auth-up migrate ## CI only (US-QG-02, issue 1698): seeds the demo for make ui-gates (DEMO_SEED_PROFILE=states); a prerequisite of ui-gates, so with -j it runs while the pinned browser image is pulled (the host browsers install with UI_GATES_HOST=1); needs Keycloak and a migrated database
	cd $(APP) && PFLANZENDEX_ENV=local DEMO_SEED_PROFILE=states pnpm --filter @pflanzendex/api run seed:demo

ui-gates: heavy-lock $(if $(and $(value SCREEN),$(filter ui-gates,$(MAKECMDGOALS))),$(error ui-gates: SCREEN measures one screen, use make one-screen SCREEN=<id>; the gates of CI run the screens of one shard, SHARD=<i>/<n>)) $(if $(CI),,db-up) auth-up e2e-origin migrate $(if $(UI_GATES_HOST),browsers,gate-browser-image) ui-gates-seed ## CI only (US-QG-01): both UI gates in one Playwright run over the screens of SHARD=<i>/<n>, the split of the register (one server start, the workers shared by both gates, issue 1698); the demo is seeded once, by its prerequisite ui-gates-seed while the browser image is pulled (issue 2429; the host browsers install with UI_GATES_HOST=1); every test of both gates runs even when one-screen tests fail, so a11y-routes is still judged; UI_SCREENS=<ids> (the touched screens of a pull request, empty: every screen) and ONE_SCREEN_SIZES=all|gate|text200 (US-QG-02, issue 2666) select what runs; UI_GATES_WORKERS=<n> (default 6); exit 1 when a test of either gate failed; needs Docker
	cd $(APP) && TAXONOMY_BUILD=off UI_SCREENS="$$RAW_UI_SCREENS" ONE_SCREEN_SIZES="$$RAW_ONE_SCREEN_SIZES" ONE_SCREEN_SHARD="$$RAW_SHARD" A11Y_ROUTES_SHARD="$$RAW_SHARD" pnpm run ui-gates

# device-check (US-DEV-01, issue 2504): the parametrized device check for people and agents, not a CI gate. SCREEN, FLOW, DEVICE,
# THEME, TEXT and FORCED reach the tool raw, like ONE_SCREEN_ONLY (issue 1608), so no value passes through make's expansion.
unexport FLOW DEVICE THEME TEXT FORCED ENGINE
export DEVICE_CHECK_SCREEN := $(value SCREEN)
export DEVICE_CHECK_FLOW := $(value FLOW)
export DEVICE_CHECK_DEVICE := $(value DEVICE)
export DEVICE_CHECK_THEME := $(value THEME)
export DEVICE_CHECK_TEXT := $(value TEXT)
export DEVICE_CHECK_FORCED := $(value FORCED)
export DEVICE_CHECK_ENGINE := $(value ENGINE)

device-check-filters: ## Refuses an unknown SCREEN, FLOW, DEVICE, ENGINE, THEME, TEXT or FORCED value before anything starts (US-DEV-01, issue 2504, issue 2911)
	cd $(APP) && pnpm --silent --filter @pflanzendex/e2e run device-check:check

device-check: device-check-filters heavy-lock $(if $(CI),,db-up) auth-up e2e-origin migrate $(if $(UI_GATES_HOST),browsers,gate-browser-image) ## Parametrized device check (US-DEV-01, issue 2504): SCREEN=<id>[,…] and/or FLOW=<name>[,…]; DEVICE=iphone16,oneplus15r,small-android,phone-360x640,tablet,tablet-portrait,tablet-air,tablet-landscape,laptop,desktop,wide,phone or the groups tablets and desktops (default the three emulated phones; the 360 x 640 phone, the tablets and the desktops are on request only, issue 3009); ENGINE=chromium|webkit (default chromium; webkit = Playwright's WebKit build, DEVICE=iphone16 only, needs UI_GATES_HOST=1 and `pnpm exec playwright install webkit`, issue 2911), THEME=light,dark (default both) and TEXT=100,200 (default 100 only, US-QG-02; TEXT=200 stays selectable), FORCED=1 for forced colors; writes packages/e2e/device-check-report/<timestamp>/ (summary.md, summary.json, screenshots); exit 1 when a check fails; needs Docker
	cd $(APP) && PFLANZENDEX_ENV=local DEMO_SEED_PROFILE=states DEMO_TAXON_FIXTURE=$(if $(CI),,reset) pnpm --filter @pflanzendex/api run seed:demo
	cd $(APP) && TAXONOMY_BUILD=off pnpm --filter @pflanzendex/e2e run device-check

a11y-routes-report: ## The findings per rule and per screen of the last `make a11y-routes` run as Markdown (job summary); report only, never fails (QG-U7)
	@cat $(APP)/packages/e2e/a11y-routes-report/report.md 2>/dev/null || echo "No a11y-routes report: run make a11y-routes first."

a11y-routes-merge: ## CI only: merges the shard reports of a11y-routes (app/packages/e2e/a11y-routes-shards) into the report of the whole run; fails unless every screen and size was measured exactly once (US-QG-01)
	cd $(APP) && UI_SCREENS="$$RAW_UI_SCREENS" pnpm --silent --filter @pflanzendex/e2e run merge-shards a11y-routes a11y-routes-shards

ui-weights: ## Rewrites the shard weights of the UI gates (register.weights.json) as the median seconds per screen and gate of the CI runs RUNS="<id> <id> <id>" (at least 3), read from the logs of their shard jobs; needs gh (US-QG-01, issue 1667)
	node tools/measure/ui-weights.mjs $$RAW_RUNS

crap: ## CRAP gate on functions in changed files (QG-K3; needs coverage output, run `make coverage` first; `ARGS=--all` for the whole project)
	cd $(APP) && node tools/check/quality/check-crap.mjs $$RAW_ARGS

spec-check: ## Spec consistency and story-to-test traceability (QG-T4)
	cd $(APP) && pnpm run specs

skills-check: ## Check agent skills in .agents/skills (trigger, paths, check command, links; US-DEV-04)
	cd $(APP) && pnpm run skills

reference-check: ## API routes and core operations named in app.md, shared components in design-system.md; baseline only shrinks (QG-T5, US-QG-10)
	cd $(APP) && pnpm run reference

# FX-41 sheet register (US-QS-32, issue 2748): the static check of the ?sheet= layers and the navigation rules that a task
# sheet keeps (SG-SHEET-01, SG-NAV-05, F-0045). It is also a step of `make gates` (gate-steps.mjs); this target runs it alone.
sheet-register: ## FX-41 sheet register (US-QS-32, issue 2748): every ?sheet= layer is a task in the register or a read layer in the baseline (only shrinks), no task sheet holds another layer, no in-app photo opens in a new tab (F-0045); static, seconds
	cd $(APP) && pnpm run sheet-register

components-check: ## Shared web components without a story or without a line in the component inventory: warnings only, exit 0 (US-DEV-05, issue 2510)
	cd $(APP) && node tools/check/quality/check-components.mjs

principles-review: ## Quarterly review of the principles register: gated and checked entries without a Caught line of the last three months; report only, exit 0 (US-QG-06)
	cd $(APP) && pnpm run principles-review

storybook: ## Component catalog (Storybook) on http://localhost:6006, light/dark toolbar, 360 px viewport (TE-18)
	cd $(APP) && pnpm run storybook

build-storybook: ## Build the component catalog to app/packages/web/node_modules/.cache/storybook (TE-18)
	cd $(APP) && pnpm run build-storybook

# Component docs and one story test for agents (US-DEV-05, issue 2523): Storybook's command form, with
# no MCP server and no dev server. sb-docs only reads the catalog; sb-test runs one story in a browser under the heavy lock.
# A quick check, not a gate: `make gates` and `make ci` stay the definition of done.
sb-docs: ## Component docs of the catalog without a dev server (US-DEV-05, issue 2523): the list of components, or NAME=<component id> for one component with its props and stories (storybook tools docs)
	cd $(APP)/packages/web && if [ -z "$$RAW_NAME" ]; then pnpm exec storybook tools docs list; else case "$$RAW_NAME" in -*|*[!a-z0-9-]*) echo "sb-docs: NAME is a component id such as lists-objectrow (lowercase letters, digits and -)" >&2; exit 2;; esac; pnpm exec storybook tools docs show --id "$$RAW_NAME"; fi

sb-test: heavy-lock $(if $(filter sb-test,$(MAKECMDGOALS)),$(if $(strip $(value STORY)),,$(error sb-test: STORY is empty, use make sb-test STORY=<story id>, for example make sb-test STORY=lists-objectrow--one-line-name))) ## One story test in a browser (addon-vitest, storybook tools test run): STORY=<story id>, for example lists-objectrow--one-line-name; a quick check, not a gate; takes the heavy lock (US-DEV-05, issue 2523)
	cd $(APP)/packages/web && case "$$RAW_STORY" in ""|-*|*[!a-z0-9-]*) echo "sb-test: STORY is a story id such as lists-objectrow--one-line-name (lowercase letters, digits and -, then -- and the export name)" >&2; exit 2;; esac; out=$$(mktemp) && pnpm exec storybook tools test run --input "{\"stories\":[{\"storyId\":\"$$RAW_STORY\"}]}" > "$$out" 2>&1; rc=$$?; cat "$$out"; if [ $$rc -eq 0 ] && grep -q "No stor[a-z]* found" "$$out"; then echo "sb-test: no story matches $$RAW_STORY" >&2; rc=1; fi; rm -f "$$out"; exit $$rc

lighthouse: heavy-lock ## Lighthouse on the built web app, mobile, median of 3 runs against the limits in app/config/gates/quality-limits.json; fails past a limit (QG-U1, FR-QG-09), plus the initial JS budget as report (QG-U6); report in app/packages/web/.lighthouseci; the build's sign-in authority is port 9, where nothing listens, as in CI (issue 1733)
	cd $(APP) && VITE_OIDC_AUTHORITY=http://127.0.0.1:9/realms/pflanzendex pnpm --filter @pflanzendex/web run build
	cd $(APP) && pnpm run bundle-budget --report
	tools/lighthouse/lighthouse-run.sh
	@summary=$(APP)/packages/web/.lighthouseci/summary.md; tools/lighthouse/lighthouse-summary.sh --check > $$summary; status=$$?; cat $$summary; exit $$status

lighthouse-signed: heavy-lock $(if $(CI),,db-up) auth-up e2e-origin migrate browsers ## Lighthouse on the signed-in /today and /collection, mobile, median of 3 runs; report only: scores never fail it, a run that cannot measure does (FR-QG-09, issue 1251); seeds the demo
	cd $(APP) && PFLANZENDEX_ENV=local DEMO_SEED_PROFILE=states pnpm --filter @pflanzendex/api run seed:demo
	tools/lighthouse/lighthouse-signed.sh

perf-nightly: $(if $(CI),,db-up) ## Load measurement of every GET route at 1,000 specimens against the budgets in app/config/gates/quality-limits.json (`perf`), plus the concurrency probe (1/4/8/16 Heute screens); report only: a budget never fails it, a broken measurement does (NFR-12, issue 1250); output in app/.cache/perf
	@mkdir -p $(APP)/.cache/perf
	cd $(APP) && PERF_SIZES=1000 PERF_SPECIES=100 PERF_RUNS="$${RAW_PERF_RUNS:-20}" pnpm --silent --filter @pflanzendex/api run perf:measure > .cache/perf/measure.json
	cd $(APP) && PERF_USERS=1,4,8,16 pnpm --silent --filter @pflanzendex/api run perf:concurrency > .cache/perf/concurrency.txt
	@cd $(APP)/packages/api && pnpm exec tsx perf/load/budget-report.ts ../../.cache/perf/measure.json > ../../.cache/perf/summary.md; status=$$?; \
	  printf '\n### Concurrency, Heute screen (/today + /specimens/hints)\n\n```text\n' >> ../../.cache/perf/summary.md; \
	  cat ../../.cache/perf/concurrency.txt >> ../../.cache/perf/summary.md; printf '```\n' >> ../../.cache/perf/summary.md; \
	  cat ../../.cache/perf/summary.md; exit $$status

bundle-report: ## Initial JS per chunk and package as Markdown against the 125 kB goal; report only, never fails (QG-U6, FR-QG-10)
	@cd $(APP) && pnpm run --silent bundle-report

health-report: ## The five most complex functions (cognitive complexity) as Markdown for the CI job summary; report only (US-QG-08)
	@cd $(APP) && pnpm run --silent health

release-tags-check: ## All v* tags come from the release workflow, no hand-set version (FR-DEV-05; needs gh auth)
	cd $(APP) && pnpm run release-tags

secrets: ## Secret scan over the full git history (gitleaks, QG-S1)
	tools/lint/gitleaks.sh

workflows: ## Lint GitHub workflows (actionlint)
	tools/lint/actionlint.sh

image-scan: ## Vulnerability scan of every container image (Grype), report only (#761, NFR-10); report in app/.cache/image-scan.md
	tools/lint/image-scan.sh

# Issue 2520, report only: the CI step "Dockerfile check" runs this target (E-30). A warning never fails it; only a docker that does not run does.
docker-check: ## Dockerfile lint of all image Dockerfiles (api, edge, keycloak, db-init, tailscale; docker build --check, no image built), report only: a warning never fails it, a docker that does not run does (issue 2520, US-DEV-05); the output goes to the job summary when GITHUB_STEP_SUMMARY is set
	docker info >/dev/null 2>&1 || { echo "docker-check: docker does not run (the daemon is down or the CLI is missing)" >&2; exit 1; }; \
	for image in api edge/web edge/proxy edge/proxy-mail keycloak db-init tailscale; do \
	  folder=$${image%%/*}; target=$${image#*/}; flags="--target $$target"; \
	  if [ "$$target" = "$$image" ]; then flags=""; fi; \
	  out=$$(docker build --check $$flags -f "$(APP)/config/deploy/docker/$$folder/Dockerfile" $(APP) 2>&1); status=$$?; \
	  printf '%s\n' "$$out"; \
	  echo "docker-check: $$image exit $$status (report only)"; \
	  if [ -n "$$GITHUB_STEP_SUMMARY" ]; then { echo "### Dockerfile check: $$image (report only, exit $$status)"; echo '```text'; printf '%s\n' "$$out"; echo '```'; } >> "$$GITHUB_STEP_SUMMARY" || echo "docker-check: the job summary is not writable (report only)" >&2; fi; \
	done

audit: ## Known high-severity vulnerabilities in dependencies (pnpm audit, QG-S2)
	cd $(APP) && pnpm run audit

unused-report: ## Code only reachable from tests and unused dependencies, report only (QG-C6, US-DEV-03); report in app/.cache/unused-report.md
	cd $(APP) && pnpm run unused-report

source-drift: ## Ask the real sources about ten fixed requests and report changed fields, report only (NFR-17, US-DEV-03; needs network); report in app/.cache/source-drift.md
	cd $(APP) && mkdir -p .cache && pnpm --silent --filter @pflanzendex/api run sources:drift > .cache/source-drift.md && cat .cache/source-drift.md

duplicates: ## Clone groups with 3+ copies (2 in app code) in changed files block, whole project is reported (QG-K4; base DUPLICATES_BASE, default origin/dev)
	cd $(APP) && pnpm run duplicates

dup: ## Share of duplicated lines in the whole project (jscpd), ratchet toward 1 % (QG-K5, FR-QG-10; config app/.jscpd.json, limit in app/config/gates/quality-limits.json)
	cd $(APP) && pnpm run dup

layout: ## File layout: at most 5 units per directory, names, component folders, baseline ratchet (QG-C4, US-QG-09)
	cd $(APP) && pnpm run layout

layout-fix: ## Fix the layout of DIR=<dir> or move files: ARGS="--move <from>=<to>"; dry run, APPLY=1 applies (FR-QG-23)
	cd $(APP) && node tools/layout-fix/layout-fix.mjs $$RAW_DIR $(if $(value APPLY),--apply) $$RAW_ARGS

layout-baseline: ## Create or lower app/config/gates/baselines/layout-baseline.json, never enlarge it (FR-QG-22)
	cd $(APP) && pnpm run layout --write-baseline

db-indexes: ## Every foreign key and tenant column (account_id) of the migrations has an index, baseline ratchet (US-QG-07)
	cd $(APP) && pnpm run db-indexes

squawk: ## Lints the migrations with squawk (rule set in app/config/lint/squawk.toml; also a step of `make gates`, issue 2512)
	cd $(APP) && pnpm run squawk

gates: secrets workflows ## Fast gates: secrets, workflows, lint, types, boundaries, unused code, format; a green result of this exact content is skipped (FRESH=1 runs all, issue 1608)
	cd $(APP) && node tools/check/delivery/supply/check-deps.mjs
	cd $(APP) && pnpm run gates

# Declares the gate files that a branch will change, before the first edit of them (US-QG-07). The Claude Code hook then asks
# one question that lists the whole plan. The paths are relative to the top of the worktree. It confirms nothing.
gate-plan: ## Declares the gate files this branch will change (FILES="a b", paths from the top of the worktree; US-QG-07): one question then covers the list, and nothing is confirmed
	node .claude/hooks/gate-plan.mjs

# Shows the gate decisions of the hook (decision, file, branch, source, actor, mode), newest last, the last 50. Read only; the owner
# reads every question, refusal and applied edit of a gate file here (US-QG-07, issue 2554).
gate-log: ## Shows the gate decisions of the hook (decision, file, branch, source), newest last, the last 50 (US-QG-07, issue 2554)
	node .claude/hooks/gate-log.mjs

# Owner only (US-QG-07, issue 2554): allows the gate files named in FILES for the rest of this branch, so that later edits of them
# pass without a question. The owner runs it in an own shell; the Bash guard refuses this target for agents.
gate-allow: ## Owner only: allows the gate files named in FILES for the rest of this branch, no question after it (US-QG-07, issue 2554)
	node .claude/hooks/gate-allow.mjs

# The local run of every part, one at a time, and every part also after a failure (US-QG-02, issue 1636). The parts, their
# order and their dependencies are CI_PARTS in app/tools/check/quality/gates/gate-steps.mjs; the runner is app/tools/dev/agent/ci-parts.mjs.
ci: ## All parts of the local CI in order (secrets, workflows, database, gates, tests, coverage, UI build); every part runs, every failure is listed at the end, exit 1 when one failed (US-QG-02)
	cd $(APP) && pnpm run ci

# The parts of `make ci`; CI runs them as parallel jobs (US-QG-02, #1118), locally `make ci` runs them one at a time.
ci-gates: secrets workflows ## Part 1 of `make ci`: secrets, workflows and the fast gates
	cd $(APP) && pnpm run ci:gates

# The docs and spec part of `make gates` on its own: CI job `docs-gates` runs it for a change to documentation (US-QG-02, #1389).
ci-docs: ## Docs and spec gates (markdown lint and links, spec checks, spec numbers, principles, skills, reference); CI job docs-gates
	cd $(APP) && pnpm run ci:docs

ci-tests: $(if $(CI),,db-up) ## Part 2 of `make ci`: all tests with coverage and the ratchet, then the CRAP check
	cd $(APP) && pnpm run ci:tests

# Part 2 in CI as jobs (issue 1125): the web suite runs as shard jobs whose blob reports the job `results` merges (issue 1682);
# the ratchet and CRAP check read the coverage outputs afterwards. Together they are exactly `make ci-tests`.
# Measured in run 42421391215 (issue 1698): the api suite 60-92 s at 85 % CPU, the db suite 40-59 s at about 30 % CPU (its files
# run one after another, fileParallelism: false), the core suite 13-19 s and the tool tests 22-26 s. api and db share the test
# database (db creates tables), so db starts only after api has ended; core and the tool tests need no database and run beside db.
ci-tests-base: $(if $(CI),,db-up) ## Part 2a: api, core and db tests with coverage, plus the tool tests; the api suite first, then the db suite (its files one after another), the core suite and the tool tests at once, since api and db share the test database (US-QG-02, issue 1698); every suite runs even when another failed; PART=api runs the api suite, PART=rest the other three (CI, issue 3300)
	@case "$$RAW_PART" in ""|api|rest) ;; *) echo "ci-tests-base: PART is api or rest" >&2; exit 2 ;; esac
	cd $(APP) && rc=0; [ "$$RAW_PART" = rest ] || pnpm run ci:tests:api || rc=1; [ "$$RAW_PART" != api ] || exit $$rc; cd .. && $(MAKE) --no-print-directory -k -j3 -Otarget ci-tests-db ci-tests-core ci-tests-tools || rc=1; exit $$rc

ci-tests-db: ## Part of ci-tests-base (US-QG-02, issue 1698): the db suite with coverage, its files one after another
	cd $(APP) && pnpm run ci:tests:db

ci-tests-core: ## Part of ci-tests-base (US-QG-02, issue 1698): the core suite with coverage
	cd $(APP) && pnpm run ci:tests:core

ci-tests-tools: ## Part of ci-tests-base (US-QG-02, issue 1698): the tool tests
	cd $(APP) && pnpm run ci:tests:tools

ci-tests-web: ## Part 2b: web tests with coverage; SHARD=<i>/<n> runs one part and writes its blob report (CI, US-QG-02)
	cd $(APP) && if [ -n "$$RAW_SHARD" ]; then pnpm run ci:tests:web:shard --shard="$$RAW_SHARD"; else pnpm run ci:tests:web; fi

# CI only (issue 1682): the blob reports of the web shards become the coverage of the whole suite. The shell check runs
# first and fails on a missing, stray or mismatched report, because Vitest merges whatever it finds and does not notice a gap.
ci-tests-web-merge: ## CI only: merges the blob reports of the web shards (app/packages/web/.vitest/blob) into the coverage of the whole suite; fails unless every shard i of n is there exactly once (US-QG-02)
	@( cd $(APP)/packages/web || exit 1; dir=.vitest/blob; \
	  [ -d "$$dir" ] || { echo "ci-tests-web-merge: no folder $$dir: every web shard writes its blob report there first" >&2; exit 1; }; \
	  n=""; have=""; \
	  for f in $$(ls -1A "$$dir"); do \
	    case "$$f" in blob-[1-9]*-[1-9]*.json) ;; *) echo "ci-tests-web-merge: $$dir/$$f is no blob report (blob-<i>-<n>.json)" >&2; exit 1 ;; esac; \
	    i=$${f#blob-}; i=$${i%%-*}; m=$${f#blob-$$i-}; m=$${m%.json}; \
	    case "$$i$$m" in *[!0-9]*) echo "ci-tests-web-merge: $$dir/$$f is no blob report (blob-<i>-<n>.json)" >&2; exit 1 ;; esac; \
	    if [ -n "$$n" ] && [ "$$m" != "$$n" ]; then echo "ci-tests-web-merge: the blob reports name $$n and $$m shards, all of them must come from one run with the same n" >&2; exit 1; fi; \
	    if [ "$$i" -lt 1 ] || [ "$$i" -gt "$$m" ]; then echo "ci-tests-web-merge: $$dir/$$f names shard $$i of $$m, which does not exist" >&2; exit 1; fi; \
	    n=$$m; have="$$have $$i"; \
	  done; \
	  [ -n "$$n" ] || { echo "ci-tests-web-merge: $$dir holds no blob report" >&2; exit 1; }; \
	  k=1; while [ $$k -le $$n ]; do \
	    case " $$have " in *" $$k "*) ;; *) echo "ci-tests-web-merge: shard $$k of $$n has no blob report in $$dir" >&2; exit 1 ;; esac; \
	    k=$$((k + 1)); \
	  done \
	) && cd $(APP) && pnpm run ci:tests:web:merge

ci-coverage: ## Part 2c: coverage ratchet and CRAP check over the coverage of all packages (run 2a and 2b first)
	cd $(APP) && pnpm run ci:coverage

# In CI the stories run as parts at once (issue 3300): part 1 also builds the app and checks the JS budget, the last part also
# runs the self-test of the conformance run. Together they are exactly `ci:ui`; a malformed SHARD fails in check-conformance.mjs.
ci-ui: ## Part 3 of `make ci`: build, initial JS budget and the blocking conformance run (needs `make browsers`); SHARD=<i>/<n> runs one part of the stories (CI, US-QG-02)
	cd $(APP) && if [ -z "$$RAW_SHARD" ]; then pnpm run ci:ui; else \
	  if [ "$${RAW_SHARD%%/*}" = 1 ]; then pnpm run build && pnpm run bundle-budget || exit 1; fi; \
	  CONFORMANCE_SHARD="$$RAW_SHARD" pnpm run conformance:part || exit 1; \
	  if [ "$${RAW_SHARD%%/*}" = "$${RAW_SHARD#*/}" ]; then pnpm run conformance:selftest; fi; fi

nightly-a11y-check: ## Release check (US-QG-02, issue 2666): the last commit status nightly-a11y of the dev head (the second parent of HEAD) must be green; red, pending or missing refuses; a hotfix (one parent) passes with a note (needs gh; CI: GH_TOKEN)
	node $(APP)/tools/workflow/a11y-nightly/release-check.mjs

touched-screens: ## CI only (US-QG-02, issue 2666): the screens that the diff since BASE (a commit id or a range; empty: every screen) touches, as the output lines ui-screens, ui-shards and ui-count of the job changes (BASE from the environment; no make expansion of it)
	@node $(APP)/packages/e2e/support/display/selection/touched-screens.ts "$$BASE"

touched-specs: ## CI only (US-QG-02, issue 2289): the specs of make e2e that the diff since BASE (a commit id or a range; empty: the full set) touches, as the output lines e2e-specs, e2e-shards and e2e-count of the job changes (BASE from the environment; no make expansion of it)
	@node $(APP)/packages/e2e/support/display/selection/select-specs.ts "$$BASE"

e2e-compare: ## CI only (US-QG-06, issue 2289): the nightly report of the browser specs as Markdown on stdout, never fails: the shard reports of this run (E2E_CURRENT, a folder; E2E_TOTAL, the shard count, optional) against the previous nightly's (E2E_PREVIOUS, a folder, optional) and the commit subjects between the two (E2E_COMMITS, a file, optional)
	@test -n "$$E2E_CURRENT" || { echo "make e2e-compare: E2E_CURRENT names the shard reports of this run" >&2; exit 2; }
	@node $(APP)/tools/workflow/e2e-nightly/compare.mjs --current-dir "$$E2E_CURRENT" $${E2E_TOTAL:+--current-total "$$E2E_TOTAL"} $${E2E_PREVIOUS:+--previous-dir "$$E2E_PREVIOUS"} $${E2E_COMMITS:+--commits "$$E2E_COMMITS"}

a11y-warning-report: ## CI only (US-QG-02, issue 2666): the rolling issue a11y-nightly gets the counts of the warning tier (WARN_DIR: the folder of the results file; RUN_URL: the link of the run; GH_TOKEN and GH_REPO); report only, never fails the job
	@node $(APP)/tools/workflow/a11y-nightly/report.mjs publish

release: ## Version, tag and GitHub release from the commits (CI on main only, US-DEV-06); first refuses unless the last nightly-a11y of the dev head is green (US-QG-02, issue 2666)
	@test -n "$(CI)" || { echo "release only runs in CI; locally use: make release-dry-run" >&2; exit 2; }
	$(MAKE) nightly-a11y-check
	cd $(APP) && pnpm exec semantic-release

release-dry-run: ## Show the next version and notes without publishing (BRANCH=dev)
	cd $(APP) && GITHUB_TOKEN="$${GITHUB_TOKEN:-$$(gh auth token)}" pnpm exec semantic-release \
		--dry-run --no-ci --branches "$${RAW_BRANCH:-$$(git branch --show-current)}"

missing-release: ## GitHub release for the version tag RELEASE_TAG=v0.4.0 on main that has none; DRY_RUN=1 only prints the notes; the workflow Release runs it (US-DEV-06, issue 3294)
	@test -n "$(CI)$(if $(value DRY_RUN),1)" || { echo "missing-release only runs in CI; locally use: make missing-release RELEASE_TAG=<tag> DRY_RUN=1" >&2; exit 2; }
	@$(if $(value DRY_RUN),DRY_RUN=1 )RELEASE_TAG="$$RAW_RELEASE_TAG" node tools/release/publish-missing-release.mjs

news-release: ## Cut the unreleased news lines into version VERSION=<x.y.z> of news.de.json and delete their fragments; commit both in one commit (US-DEV-06)
	@test -n "$$RAW_VERSION" || { echo "news-release: set VERSION=<x.y.z>, the version release-dry-run prints" >&2; exit 2; }
	node tools/repo/news-release.mjs "$$RAW_VERSION"

worktree: ## New worktree and branch (BRANCH=feat/x) with its own ports; claim check first (opt-out SKIP_CLAIM_CHECK=1, US-DEV-08)
	tools/repo/worktree-new.sh "$$RAW_BRANCH"

worktree-clean: ## List the worktrees under .worktrees/ whose pull request is merged and that hold no unsaved work, with the reason for each one kept; APPLY=1 (only 1) removes them with their local branch; run make db-prune afterwards for their test databases (US-DEV-08, issue 3431)
	cd $(APP) && $(if $(filter 1,$(value APPLY)),APPLY=1 )node tools/workflow/worktree/worktree-clean.mjs

ci-reuse: ## CI only: reuse a green job (JOBS="app ds-snapshots") of the same PR head commit after a title/body edit (US-QG-02, #404)
	cd $(APP) && node tools/workflow/actions/ci-reuse/ci-reuse.mjs $$RAW_JOBS

ci-wait: ## Wait until every check of a PR head has finished, then print the real result per job (PR=<n>; exit 1 on a failure, a conflict or a required job that never ran; US-DEV-13)
	cd $(APP) && node tools/workflow/actions/ci-reuse/ci-wait.mjs "$$REST_PR"

merge: ## Merge a PR into dev as an agent (PR=<n>): green ci-status, known story, no gate file (ADR 0005)
	cd $(APP) && node tools/workflow/merge-pr.mjs "$$REST_PR"

auto-merge: ## Wait for the CI of a PR (PR=<n>), then merge it with every make merge check; a gate PR is refused at the end, after CI; red CI merges nothing; never arms GitHub auto-merge; it runs in the session's background, so it ends with that session and the PR then stays open, nothing half done (US-DEV-13)
	cd $(APP) && node tools/workflow/actions/ci-reuse/ci-wait.mjs "$$REST_PR" && node tools/workflow/merge-pr.mjs "$$REST_PR"

gate-review: ## Open PRs into dev that change a gate file: CI as it stands, conflicts, age, whether a limit, baseline or allowlist moved looser (read-only, US-QG-07)
	cd $(APP) && node tools/workflow/actions/ci-reuse/gate-review/gate-review.mjs

# The nightly fixer (US-QG-02, issue 2670). CI only: nightly-fixer.yml passes every value through the environment, and the
# recipes read it there as a quoted shell variable, so no value is expanded by make. No dependencies are installed for plan
# and publish: both scripts import Node built-ins only.
ci-pnpm: ## CI only: install pnpm in the version of the packageManager field of app/package.json, for a job that uses no cache (US-QG-02)
	@test -n "$$CI" || { echo "ci-pnpm only runs in CI" >&2; exit 2; }
	npm install -g "pnpm@$$(node -p "require('./app/package.json').packageManager.slice(5)")"

nightly-fixer-plan: ## CI only: which failed jobs of a Nightly run get a fix (environment RUN_ID, REPO; writes the step outputs; US-QG-02)
	@test -n "$$CI" || { echo "nightly-fixer-plan only runs in CI" >&2; exit 2; }
	@node app/tools/workflow/nightly-fixer/plan-cli.mjs --run-id "$$RUN_ID" --repo "$$REPO"

nightly-fixer-publish: ## CI only: check the fixer's report and patches, then write pull requests and issues (environment RUN_ID, REPO, HEAD_SHA, JOBS, REPORT_DIR, SCRATCH, WORKDIR, GH_TOKEN; US-QG-02)
	@test -n "$$CI" || { echo "nightly-fixer-publish only runs in CI" >&2; exit 2; }
	@node app/tools/workflow/nightly-fixer/publish-cli.mjs --run-id "$$RUN_ID" --repo "$$REPO" --head-sha "$$HEAD_SHA" --jobs "$$RAW_JOBS" --report-dir "$$REPORT_DIR" --scratch "$$SCRATCH" --workdir "$$WORKDIR"

repo-stats: ## Regenerate the statistics block in README.md (once per release PR, see release-checklist; US-DEV-10)
	tools/repo/repo-stats.sh

pr: ## Before review (PR=<n> optional): push and mark the PR ready (US-DEV-13)
	tools/repo/pr-ready.sh "$$REST_PR"

claim: ## Claim a story before working on it (ISSUE=<n>): assignee, status, branch, draft PR; refuses duplicate work (US-DEV-08)
	cd $(APP) && node tools/workflow/claim/claim.mjs "$$REST_ISSUE"

issue: ## New issue with type and epic labels and the board fields Typ, Epic, Priority, Release and Status Todo (TYPE=story EPIC=ACC PRIORITY=P1 TITLE="…" BODY=<file.md> [RELEASE=R3]); Release by rule (bug by priority P0/P1 R1, P2 R2, P3 R4; epic none; other types R2) unless RELEASE overrides it; refuses unknown values before creating anything (FR-DEV-10)
	cd $(APP) && node tools/workflow/actions/issue/issue-cli.mjs create --type "$$RAW_TYPE" --epic "$$RAW_EPIC" --priority "$$RAW_PRIORITY" --title "$$REST_TITLE" --body-file "$$RAW_BODY_FILE" $(if $(value RELEASE),--release "$$RAW_RELEASE")

issue-check: ## Check the type and epic labels of an issue (ISSUE=<n> [EVENT=opened|edited|labeled|unlabeled]): comment and needs-triage when invalid, needs-triage removed when valid (CI: issue-check.yml, FR-DEV-10)
	cd $(APP) && node tools/workflow/actions/issue/issue-cli.mjs check --issue "$$REST_ISSUE" --event "$$RAW_EVENT"

issue-sync: ## Set the board fields Typ and Epic of an issue, and Status Todo when it has none (ISSUE=<n> TYPE=<label> EPIC=<code>); CI runs it with the project token (FR-DEV-10)
	cd $(APP) && node tools/workflow/actions/issue/issue-cli.mjs sync --issue "$$REST_ISSUE" --type "$$RAW_TYPE" --epic "$$RAW_EPIC"

project-status: ## Move the project status of the PR that was merged or closed (CI: project-status.yml, US-DEV-05); the GitHub App token comes in GH_TOKEN
	node $(APP)/tools/workflow/actions/project-status/project-status.mjs event "$$GITHUB_EVENT_PATH"

project-status-close: ## Close the issues a merged PR into main released (CI: project-status.yml after project-status, issue 2696): CLOSE_ISSUES="3 5" and PR_NUMBER from the environment; the job token comes in GH_TOKEN
	node $(APP)/tools/workflow/actions/project-status/project-status.mjs close

deploy-test-decide: ## Decide whether a merge into dev deploys the test environment (CI: deploy-test.yml, TE-23)
	node $(APP)/tools/workflow/actions/deploy-test/decide.mjs

deploy-test-order: ## Order check of a deploy: skip a stale automatic run, ask for a backup before a migration (CI: deploy.yml, TE-23)
	node $(APP)/tools/workflow/actions/deploy-test/order.mjs

deploy-test-comment: ## Comment on the issues of a test deploy (CI: deploy.yml, TE-23)
	node $(APP)/tools/workflow/actions/deploy-test/comment.mjs

board: ## Who works on which open story of a release (board field Release, RELEASE="R1 Parität"); flags STALE and DOUBLE (CLAIM_STALE_HOURS, US-DEV-08)
	cd $(APP) && node tools/workflow/board.mjs "$$RAW_RELEASE"

status-check: ## Project status vs. pull requests, open items without a status, missing priorities (US-DEV-05); exit 1 on drift
	cd $(APP) && node tools/workflow/actions/project-status/project-status.mjs check

retro: ## Issue flow retro: created vs. closed per day, burndown (US-DEV-11); prints it, WRITE=1 rewrites the pinned report issue
	cd $(APP) && node tools/workflow/actions/retro/retro.mjs $(if $(value WRITE),--write)

clean: ## Remove build output and node_modules
	cd $(APP) && rm -rf node_modules packages/*/node_modules packages/*/dist

clean-ports: ## Stop the processes that listen on the dev ports of this worktree (API and web; only your own processes, each one named; 3000 and 5173 in the main checkout; US-DEV-01)
	cd $(APP) && node tools/workflow/worktree/clean-ports.mjs

backup: ## Back up the database (app/config/deploy/backups)
	$(APP)/config/deploy/scripts/backup.sh

restore-test: ## Restore test in a throwaway container (needs Docker)
	$(APP)/config/deploy/scripts/restore/restore-test.sh

upgrade-test: ## Test of the move to a new PostgreSQL major in throwaway containers, with a failed and a repeated run (needs Docker; US-DEV-07)
	$(APP)/config/deploy/scripts/restore/upgrade-test.sh
