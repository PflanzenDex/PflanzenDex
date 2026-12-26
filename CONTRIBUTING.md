# Contributing

Short version for humans and agents. The rules themselves live in the specs; this file only shows the path.

**Platforms:** the tooling runs on macOS and Linux (CI runs on Ubuntu). It needs bash, GNU make and `flock` (util-linux); on macOS put the Homebrew GNU tools first on `PATH`. On Windows, work inside WSL 2: native Windows is not supported and not tested (owner decision 2026-11-20, issue 2310).

1. **Spec first.** Every change belongs to a story or requirement in `docs/specs/product/` (start with `README.md`). If it is missing, extend the spec first. Everything is written in English (specs, docs, code, commits, PRs); only the texts users see in the app are German.
2. **One task, one branch, one worktree** (E-13, US-DEV-08): `make worktree BRANCH=feat/pha-02-care-phase`. Branches start from `dev`.
   Create issues with `make issue` (type, epic and priority labels and board fields, Release included unless `RELEASE=` overrides the rule; FR-DEV-10): a type or epic label outside `app/config/project/issue-taxonomy.json` is refused, and an issue without both gets `needs-triage`. If the board cannot be reached, the issue is still created: the output names the board fields that are not set (`docs/guides/operations/parallel-work.md`, "The GraphQL budget").
3. **Tests from the acceptance criteria**, with the story ID in the test name (P-06).
4. **`make ci`** green locally before opening the PR (Docker must run: `make workflows` and the test database). `make help` lists all targets.
5. **PR into `dev`** with a Conventional Commits title; `make pr` checks the title and the changelog entry, pushes the branch, waits until GitHub shows the head and then marks the draft PR ready for review, which starts its one CI run (US-DEV-13, issue 1608). A failed check pushes nothing; on a GraphQL rate limit it retries a few times and then exits 75 with the time to run it again (`feat(pha): …`, `fix(bes): …`, `docs: …`); the squash turns it into the commit message. Fill in the template and update the spec status in the same PR. A merge into `dev` deploys the test environment by itself when the pull request is a `feat` or `fix` with a news fragment (TE-23, ADR 0022). Add `[deploy-test]` to the title or the body to deploy without a fragment, or `[skip-deploy]` to keep the merge from deploying (it wins over `[deploy-test]`).
6. **Merge** only with a green `ci-status`. PRs into `dev` need no approval; PRs into `main` need one (admins may merge their own); agents merge into `dev` with `make merge PR=<n>` (rulesets, ADR 0001 and 0005). No direct pushes to `dev` or `main`.
7. **Release:** PR `dev` → `main` as a merge commit; version and notes are generated automatically (US-DEV-06).

Gates, thresholds and exception lists are never loosened to turn a red run green. If a rule is wrong, change it in its own PR with a justification (US-QG-07).

Report security issues privately: see `SECURITY.md`.
