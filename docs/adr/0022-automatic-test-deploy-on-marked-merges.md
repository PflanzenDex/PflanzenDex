# 0022 · The test environment deploys by itself after a marked merge into dev

- **Status:** accepted by the project owner on 2026-12-24 (issue #3219, the owner decisions in the issue). Implemented in two pull requests: PR 1 (the TE-23 row, the deploy script and the guides) and PR 2 (the workflows, the decide, order and comment scripts, the record and the migration backup). Not yet merged.
- **Story:** TE-23 (#3219). It changes the test-environment part of E-14 and FR-QG-14 (TE-19 is unchanged for production).
- **Refs:** E-14, FR-QG-14, TE-21 (#2832), TE-22 (#2965), ADR 0020 (images on GHCR), #1621 (the smoke test covers more of the app; it matters more with this change).

## Context

Every deploy to the test environment was a deliberate, manual step (E-14, TE-19): someone started `deploy.yml` by hand. A merged feature waited until a person noticed it, so the test host often ran an old `dev`. The owner wants a marked merge to reach the test environment without a manual step, and wants the risks that automation adds to stay bounded: one deploy at a time, a backup before a migration, a failed deploy that returns to the old version, and a stale run that never replaces a newer commit.

## Decision

1. **Which merges deploy.** `deploy-test.yml` runs on a push to `dev`. The `decide` script reads the pull request that landed the commit. The merge deploys when the pull request is a `feat` or `fix` that adds a news fragment with a title (the rule of the changelog gate QG-U3), or when its title or description contains `[deploy-test]`. `[skip-deploy]` in the title or the description turns the deploy off, and wins over `[deploy-test]`. The run writes the reason to its job summary, also when nothing deploys.
2. **Only the test environment, only `dev`.** The automatic path calls `deploy.yml` as a reusable workflow with `environment: test` and `ref: dev`. `deploy.yml` refuses a push event for anything but `test` on `dev`, and refuses `prod` for anything but a stable tag `vX.Y.Z` on `main`. The production path is unchanged: a deliberate, manual step.
3. **One deploy at a time, bundled.** The caller job has its own concurrency group with cancel-in-progress off. While a deploy runs, a newer marked merge waits in that group; when the group frees, a waiting run starts and deploys the newest `dev`, so several merges arrive in one deploy. The deploy job keeps its environment group `deploy-test` (the lock on the host).
4. **Order.** Before any change on the host, an automatic run compares its commit with the commit recorded on the host (the named volume `pflanzendex_deploystate`). A commit that is an ancestor of the recorded commit, and the recorded commit lies on `dev`, is skipped and the run says so. A branch deployed by hand is replaced by the next marked merge of `dev`.
5. **Migration backup.** A deploy with no record, or with any change under `app/packages/db/migrations/` (or a compare list at its limit of 300 files), backs up the app and the sign-in database before the migration runs. The backup runs `backup.sh` on the runner through the deploy's SSH context, copies each dump into the host volume `pflanzendex_backups`, checks its size and keeps the newest three of each kind. A failed backup stops the deploy before any change on the host; it does not start the rollback.
6. **Failure.** A failed deploy restores the previous version (the rollback of `remote-deploy.sh`), the run is red, and no issue is opened. The next marked merge starts a new deploy.
7. **Record.** The commit is written to the host record only after the smoke test passed, so the record always names a commit that runs.
8. **Comment.** After a successful deploy of `dev`, each issue named by the pull requests that are new on the test environment gets one comment with the date, the time in UTC and the version. The comment carries a hidden marker with the commit, so a rerun posts nothing new for that commit. Commits that main already has are not reported.

## Alternatives

| Option                                                               | Verdict                                                                                                                                                                                                                                                       |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deploy every merge to dev                                            | Rejected by the owner: a merge without a user-visible change would start a deploy with a migration and a backup.                                                                                                                                              |
| Deploy from `main` after each release only                           | Rejected: the test environment is for the unreleased `dev` state, which is the point of E-14's test environment.                                                                                                                                              |
| Keep the manual step and remind the owner                            | Rejected: the owner asked for no manual step on a marked merge.                                                                                                                                                                                              |
| Record the commit in a file in the repository                        | Rejected: a commit on `dev` would change the file it describes. The record lives on the host next to the data it describes.                                                                                                                                  |
| Use the job's `needs` order instead of concurrency for "one at a time" | Rejected: `needs` orders jobs of one run, not runs of the same workflow. The concurrency group orders runs.                                                                                                                                                  |

## Consequences

- A marked merge reaches the test environment in one deploy, without a person. The owner sees each deploy in the job summary and as a comment on each issue.
- The test environment can lag behind `dev` by one deploy while a deploy runs; the bundled next deploy catches up.
- The pull request template, `CONTRIBUTING.md` and both workflows are gate files: the owner merges them.
- `backup.sh` keeps its dumps by age (`BACKUP_RETENTION_DAYS`, 14 days). The deploy runs it into a temporary folder, so that age rule touches only the temporary copy; the host volume keeps the newest three dumps of each kind. This deviates from the age rule of `backup.sh` on purpose and is named here so that nobody reads the two as one policy.

## Not verified without a deploy

- The reusable-workflow chain (`deploy-test.yml` calling `deploy.yml` with `secrets: inherit`, the caller's concurrency group, the permissions the chain may hold) is checked against GitHub's documentation, not by a run.
- The migration backup and the record are tested with a fake docker; the real volumes and the real `backup.sh` run for the first time at the first automatic deploy.
- The comment's commit list uses the compare API, which lists at most 250 commits; a longer list is said in the summary, not hidden.
