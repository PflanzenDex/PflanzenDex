# 0022 · The test environment deploys by itself after a marked merge into dev

- **Status:** accepted by the project owner on 2026-12-24 (issue #3219, the owner decisions in the issue). Implemented in two pull requests: PR 1 (the TE-23 row, the deploy script and the guides) and PR 2 (the workflows, the decide, order and comment scripts, the record and the migration backup). Not yet merged.
- **Story:** TE-23 (#3219). It changes the test-environment part of E-14 and FR-QG-14 (TE-19 is unchanged for production).
- **Refs:** E-14, FR-QG-14, TE-21 (#2832), TE-22 (#2965), ADR 0020 (images on GHCR), #1621 (the smoke test covers more of the app; it matters more with this change).

## Context

Every deploy to the test environment was a deliberate, manual step (E-14, TE-19): someone started `deploy.yml` by hand. A merged feature waited until a person noticed it, so the test host often ran an old `dev`. The owner wants a marked merge to reach the test environment without a manual step, and wants the risks that automation adds to stay bounded: one deploy at a time, a backup before a migration, a failed deploy that returns to the old version, and a stale run that never replaces a newer commit.

## Decision

1. **Which merges deploy.** `deploy-test.yml` runs on a push to `dev`. The `decide` script reads the pull request that landed the commit. The merge deploys when the pull request is a `feat` or `fix` that adds a news fragment with a title (the rule of the changelog gate QG-U3), or when its title or description contains `[deploy-test]`. `[skip-deploy]` in the title or the description turns the deploy off, and wins over `[deploy-test]`. HTML comments are removed from the description before the markers and the issue references are read, so the hidden text of the pull request template does not count as a marker. The run writes the reason to its job summary, also when nothing deploys.
2. **Only the test environment, only `dev`.** The automatic path calls `deploy.yml` as a reusable workflow with `environment: test` and `ref: dev`. `deploy.yml` refuses a push event for anything but `test` on `dev`, and refuses `prod` for anything but a stable tag `vX.Y.Z` on `main`. The production path is unchanged: a deliberate, manual step. The GitHub environment `test` allows only the branch `dev` (an owner setting, 2026-12-26; no code): every test run starts from `dev`, a run by hand is `gh workflow run deploy.yml --ref dev -f environment=test -f ref=<branch>`, and `ref` names the commit to deploy. A change to `deploy.yml` itself is tried on the test host only after it is on `dev`.
3. **One deploy at a time, bundled.** The caller job has its own concurrency group with cancel-in-progress off. While a deploy runs, a newer marked merge waits in that group; when the group frees, a waiting run starts and deploys the newest `dev`, so several merges arrive in one deploy. The deploy job keeps its environment group `deploy-test` (the lock on the host).
4. **Order.** Before any change on the host, an automatic run compares its commit with the commit recorded on the host (the named volume `pflanzendex_deploystate`). A commit that is an ancestor of the recorded commit, and the recorded commit lies on `dev`, is skipped and the run says so. A branch deployed by hand is replaced by the next marked merge of `dev`.
5. **Migration backup.** A deploy with no record, or with any change under `app/packages/db/migrations/`, under the Keycloak or db-init inputs (`app/config/deploy/docker/keycloak/`, `app/config/deploy/docker/db-init/`), or a compare list at its limit of 300 files, backs up the app and the sign-in database before the reset and the migration. The backup runs `backup.sh` from the runner against the host's database container, which checks each dump with `pg_restore -l` inside that container when it is written. The dumps pass through the runner: each is copied into a temporary name in the host volume `pflanzendex_backups`, and renamed only after its size and sha256 match the local file; a failed copy removes its temporary file. The run needs exactly one app dump and one sign-in dump; any other count stops the run before the migration. The copies are kept owner-only (umask 077), the runner's working folder is removed on exit, and the newest three of each kind are kept. A failed backup stops the deploy before any change on the host, and it does not start the rollback.
6. **Failure.** A failed deploy restores the previous version (the rollback of `remote-deploy.sh`), the run is red, and no issue is opened. The next marked merge starts a new deploy.
7. **Record.** The commit is written to the host record only after the smoke test passed, so the record always names a commit that runs.
8. **Comment.** After a successful deploy of `dev`, each issue named by the pull requests that are new on the test environment gets one comment with the date, the time in UTC and the version. The comment carries a hidden marker with the commit, so a rerun posts nothing new for that commit. A deploy comments on at most 20 issues; the job summary and a warning name the issues left out, and those get no comment (a rerun does not add them). Commits that main already has are not reported.

## Alternatives

| Option                                                                 | Verdict                                                                                                                     |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Deploy every merge to dev                                              | Rejected by the owner: a merge without a user-visible change would start a deploy with a migration and a backup.            |
| Deploy from `main` after each release only                             | Rejected: the test environment is for the unreleased `dev` state, which is the point of E-14's test environment.            |
| Keep the manual step and remind the owner                              | Rejected: the owner asked for no manual step on a marked merge.                                                             |
| Record the commit in a file in the repository                          | Rejected: a commit on `dev` would change the file it describes. The record lives on the host next to the data it describes. |
| Use the job's `needs` order instead of concurrency for "one at a time" | Rejected: `needs` orders jobs of one run, not runs of the same workflow. The concurrency group orders runs.                 |

## Consequences

- A marked merge reaches the test environment in one deploy, without a person. The owner sees each deploy in the job summary and as a comment on each issue.
- The test environment can lag behind `dev` by one deploy while a deploy runs; the bundled next deploy catches up.
- The pull request template, `CONTRIBUTING.md` and both workflows are gate files: the owner merges them.
- `backup.sh` keeps its dumps by age (`BACKUP_RETENTION_DAYS`, 14 days). The deploy runs it into a temporary folder, so that age rule touches only the temporary copy; the host volume keeps the newest three dumps of each kind. This deviates from the age rule of `backup.sh` on purpose and is named here so that nobody reads the two as one policy.
- **Accepted risk (owner, 2026-12-26, M3):** agents merge the deploy scripts like other code. The scripts that are not gate files (`app/config/deploy/` and `app/tools/workflow/actions/deploy-test/`) can change without a person's review before the merge. A merged change to them reaches the test environment on the next automatic deploy, and no person reviews that run before it starts. The owner accepted the risk for the test environment. A prod deploy never runs automatically, and a change to `deploy.yml` reaches the test host only after it is on `dev` (decision 2). Before a production host is set up, the CI network identity and client must be separate per environment; until then this acceptance does not cover prod.

## Not verified without a deploy

- The reusable-workflow chain (`deploy-test.yml` calling `deploy.yml` with `secrets: inherit`, the caller's concurrency group, the permissions the chain may hold) is checked against GitHub's documentation, not by a run.
- The migration backup and the record are tested with a fake docker; the real volumes and the real `backup.sh` run for the first time at the first automatic deploy. The temporary-name copy, the sha256 check, the owner-only mode and the Keycloak and db-init inputs are not yet seen on a host.
- The order of the backup before the reset and the rollback condition are checked by the workflow tests and a YAML parse of the draft, not by a run of GitHub Actions.
- The comment cap of 20 and the HTML-comment rule are tested with the real pull request template, not with a real pull request.
- The comment's commit list uses the compare API, which lists at most 250 commits; a longer list is said in the summary, not hidden.
