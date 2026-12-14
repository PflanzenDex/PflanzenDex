# CI critical path after Turborepo and gate cache warming: where the time goes (issue 2547)

As of: 2026-12-14 · Issue 2547 · Measurement only. Nothing in the repository changed except this record. The owner decided on 2026-12-14 that this is a read-only spike.

## Summary

- **A full pull request run takes 9.8 to 12.9 minutes** (wall time of 8 runs, median 11.9 minutes). The owner's figure of 9 to 11 minutes holds for the faster half of the runs.
- **The UI shards set the wall time in every run.** The slowest `ui shard` ends between 521 s and 724 s after the run start. Every other job ends within 404 s. So the work of #2868 (pnpm and Turborepo caching) and #2874 (gate cache warming) cut job times that were not on the critical path. The wall time did not drop because of them.
- **Setup is small. Tests are large.** A shard needs 52 to 81 s before its first test (median about 72 s), and then it runs 6.1 to 10.3 minutes of Playwright tests (median about 6.9 minutes).
- **Every one of the 8 runs ran every screen.** The mapper `touched-screens` found "all screens" in 8 of 8 runs. In 3 of them (2 pull requests) only files that are not UI inputs caused it.
- **One shard is slow in most runs.** The slowest shard ended 15 to 173 s (mean 107 s) after the median shard. The same screens took 2264 s of test time on one runner and 3350 s on another.
- **Proposed savings, for the owner to pick** (section "Proposals"):
  1. Narrow the "all screens" rule of `touched-screens`: 3 to 5 minutes on 3 of 8 runs, about 1.5 minutes on average.
  2. Cut the straggler: 8 shards instead of 6, about 1.5 minutes.
  3. Start the browser image pull at the start of the job: 15 to 25 seconds.

## Method

REST only, with `gh api` (no GraphQL, no local test run, no Docker build; the phone carried no load).

1. `gh run list --workflow ci.yml --event pull_request --limit 60` and the filter "success and longer than 300 s" gave the full runs. A shorter run is a reuse, a title edit or a docs-only run.
2. `GET /repos/{repo}/actions/runs/{id}` for the start and end of the run. `GET /repos/{repo}/actions/runs/{id}/jobs` for `created_at`, `started_at`, `completed_at` and the steps of each job.
   - **Queue time** is `started_at - created_at` of the job.
   - **Run time** is `completed_at - started_at`.
3. `GET /repos/{repo}/actions/jobs/{id}/logs` for the shard logs (time stamps of the make targets, the image pull time that `make` prints, and the Playwright summary) and for the cache lines of `app-gates` and `app-ui`.
4. `GET /repos/{repo}/pulls/{n}/files` for the files of each pull request. The function `classify` of `app/packages/e2e/support/display/selection/touched-screens.ts` ran once over these files (a read of a table, not a test run).

The 10 runs, newest first. #2868 merged on 2026-12-14 at 09:25 UTC and #2874 on 2026-12-13 at 22:17 UTC.

| Run         | Start (UTC) | Pull request | Note                                                                               |
| ----------- | ----------- | ------------ | ---------------------------------------------------------------------------------- |
| 49344661910 | 12-14 17:12 | #2887        |                                                                                    |
| 49316086718 | 12-14 15:00 | #2885        |                                                                                    |
| 49313310009 | 12-14 14:47 | #2885        |                                                                                    |
| 49302481324 | 12-14 13:55 | #2880        |                                                                                    |
| 49290553459 | 12-14 13:32 | #2879        | Attempt 2 (a rerun). The queue time and the wall time are not usable. Shards only. |
| 49255401066 | 12-14 09:33 | #2873        |                                                                                    |
| 49254228002 | 12-14 09:26 | #2877        | Event "edited": the `reuse` job ran and reused every result. Not a full run.       |
| 49254083230 | 12-14 09:25 | #2877        | First run after the merge of #2868.                                                |
| 49251898289 | 12-14 09:13 | #2868        | The run of #2868 itself, on the pnpm setup with a cold Turborepo cache.            |
| 49182184177 | 12-14 00:00 | #2875        | After #2874, before #2868. Kept as the nearest run before the pnpm change.         |

Fewer than 10 full runs exist since #2868: there are 6 full runs after its merge. The 4 runs that came before it or were not full are named above, so that the sample size is clear. The wall-time statistics use the 8 runs without the rerun and without the `reuse` run.

## Wall time and the critical path

Times are seconds from the start of the run.

| Run         | Wall s | `changes` ends | Slowest shard (start to end) | Fastest shard ends | Other jobs end | `results` s | `ci-status` s |
| ----------- | -----: | -------------: | ---------------------------- | -----------------: | -------------: | ----------: | ------------: |
| 49344661910 |    775 |             18 | shard 5 (21 to 724)          |                451 |            300 |          36 |             9 |
| 49316086718 |    774 |             27 | shard 3 (32 to 718)          |                499 |            315 |          34 |            13 |
| 49313310009 |    586 |             23 | shard 4 (26 to 521)          |                493 |            303 |          35 |            21 |
| 49302481324 |    719 |             15 | shard 5 (18 to 659)          |                469 |            300 |          35 |            18 |
| 49255401066 |    659 |             17 | shard 5 (20 to 590)          |                472 |            300 |          51 |            11 |
| 49254083230 |    614 |             26 | shard 6 (29 to 568)          |                499 |            404 |          32 |             7 |
| 49251898289 |    711 |             14 | shard 4 (17 to 671)          |                464 |            330 |          25 |             8 |
| 49182184177 |    745 |             21 | shard 4 (24 to 698)          |                458 |            298 |          30 |            10 |

The critical path is the same in each run: `changes` (14 to 27 s), then the slowest `ui shard`, then `results` (25 to 51 s), then `ci-status` (7 to 21 s). "Other jobs" are `app-gates`, `app-tests`, both `app-tests-web` shards, `app-ui`, `ds-snapshots`, `lighthouse`, `metadata` and `dependency-review`. They end at 298 to 404 s, so each has at least 2 minutes of slack against the fastest shard.

## Jobs other than the UI shards

Median of 8 runs, in seconds. Queue time is 2 to 5 s for every job in 7 of 8 runs.

| Job                 | Run time (range) | Setup inside the job (from the steps)        | Test or gate step           |
| ------------------- | ---------------: | -------------------------------------------- | --------------------------- |
| `app-ui`            | 281 (275 to 375) | checkout 7, setup-app 12, `make browsers` 37 | `make ci-ui` 221            |
| `ds-snapshots`      | 194 (163 to 222) | checkout 6, setup-app 11                     | 199                         |
| `app-tests`         | 179 (165 to 232) | containers 11, checkout 7, setup-app 7       | 133                         |
| `app-tests-web (1)` | 212 (194 to 287) | checkout 4, setup-app 10                     | 192                         |
| `app-tests-web (2)` | 187 (152 to 255) | checkout 4, setup-app 10                     | not recorded                |
| `app-gates`         |  118 (84 to 213) | checkout 7, setup-app 11                     | 55 gates + 23 health report |
| `lighthouse`        |    74 (64 to 79) | checkout 4, setup-app 11                     | 45                          |
| `results`           |    35 (25 to 51) | checkout 7, setup-app 12                     | 10                          |
| `changes`           |    14 (11 to 22) |                                              |                             |
| `metadata`          |    26 (19 to 33) |                                              |                             |
| `dependency-review` |     12 (9 to 25) |                                              |                             |
| `ci-status`         |     10 (7 to 21) |                                              |                             |

The step times in the third and fourth columns are from one run (49302481324). The run times are from all 8 runs.

In every job the setup is 20 to 50 s: checkout 4 to 7 s, and `setup-app` (restore of `node_modules` and Node) 7 to 12 s. `app-ui` adds 37 s for `make browsers`.

## UI shards (6 shards per run)

One row per run. "Test" is the Playwright time that the log prints (`N passed (X m)`). "Before tests" is the time from the start of the job to the end of the demo seed. "Pull" is the time of the pinned Playwright image pull that `make ui-gates` prints. A flaky test that passed on retry is marked with `*`.

| Run         | Test minutes, shards 1 to 6       | Before tests s, shards 1 to 6 | Pull s, shards 1 to 6   |
| ----------- | --------------------------------- | ----------------------------- | ----------------------- |
| 49344661910 | 8.1\*, 6.7, 9.1, 6.1, 10.3\*, 6.8 | 68, 73, 73, 59, 76, 79        | 43, 25, 48, 38, 39, 17  |
| 49316086718 | 10.1\*, 7.1, 10.0, 6.8, 6.4, 9.7  | 74, 77, 75, 69, 67, 69        | 40, 39, 38, 26, 23, 39  |
| 49313310009 | 6.8, 6.5, 6.5, 6.8, 6.6, 6.6      | 75, 77, 63, 81, 63, 74        | 16, 18, 24, 17, 24, 19  |
| 49302481324 | 6.9, 6.3, 6.9, 6.3, 9.4, 6.8      | 74, 67, 75, 79, 67, 80        | 17, 43, 38, 16, 41, 18  |
| 49290553459 | 9.0\*, 8.3, 7.1, 7.0, 9.0, 6.8    | 72, 69, 75, 68, 106, 62       | 41, 280, 17, 25, 61, 25 |
| 49255401066 | 6.2, 6.2, 7.1, 6.8, 8.1, 6.7      | 77, 66, 52, 65, 79, 64        | 18, 23, 40, 24, 45, 25  |
| 49254083230 | 6.5, 7.1, 7.1, 7.1, 7.3, 7.7      | 75, 68, 66, 78, 80, 72        | 17, 40, 25, 17, 17, 39  |
| 49251898289 | 6.6, 6.3, 7.3, 9.6, 7.2, 6.9\*    | 61, 61, 75, 68, 80, 66        | 42, 24, 19, 40, 17, 26  |
| 49182184177 | 6.1, 6.5, 7.9, 9.8, 7.0, 7.9      | 62, 70, 78, 75, 71, 80        | 39, 17, 36, 41, 17, 45  |

- **Test time:** median about 6.9 minutes over the 48 shards of the 8 normal runs. 10 of the 48 shards (21 %) ran 8 minutes or longer. Every shard runs 264 to 273 tests, so the test count does not explain the spread.
- **The spread comes from the runner, not from the screens.** Shard 3 of run 49316086718 and shard 3 of run 49313310009 ran the same 268 to 270 screens. The summed test durations in their logs are 3350 s and 2264 s (1.48 times). The runner is the hosted standard runner of a public repository.
- **Before the first test:** 52 to 81 s (106 s once). The parts, from the log of shard 5 of run 49344661910 (76 s): runner start and Postgres service 7 s, checkout 6 s, `setup-app` 18 s (cache restore of `node_modules` 10 s), then 42 s in `make ui-gates` before the seed: `migrate` 2 s, Keycloak start about 29 s, image pull 39 s, seed 3 s.
- **Image pull:** 16 to 48 s. It is bimodal (16 to 26 s and 36 to 48 s). One outlier took 280 s (run 49290553459, shard 2).
- **Queue time:** 2 to 7 s in 47 of 48 shards. The exceptions were 9, 14, 47 s in run 49255401066 (other runs were active at the same time).

## Caches

| Cache                                           | Result in the 8 runs                                                                                                                                                                                 |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `node_modules` (actions cache)                  | Hit in every job of every run. Restore takes 7 to 12 s. `pnpm install` never ran.                                                                                                                    |
| `check-tools`                                   | Hit in `app-gates` in 8 of 8 runs.                                                                                                                                                                   |
| `gates-cache` (#2874)                           | Hit in 7 of 8 runs. One miss in run 49254083230, the first run after #2868 changed the key inputs.                                                                                                   |
| Turborepo (`typecheck` in `app-gates`, 5 tasks) | 4 of 5 tasks hit in 3 runs, 3 of 5 in 1 run, 0 of 5 in 3 runs (49313310009, 49254083230, 49251898289), and the run 49182184177 had no Turborepo task yet.                                            |
| Turborepo (`build` in `app-ui`, 1 task)         | Miss in all 7 runs that use it. It takes 1.3 s, so a hit saves nothing.                                                                                                                              |
| Turborepo for tests                             | Not used. `app-tests` and `app-tests-web` run `make` targets, not Turborepo tasks.                                                                                                                   |
| `ci-reuse`                                      | The `reuse` job was skipped in every full run (it runs on edited and ready-for-review events). In run 49254228002 it ran 565 s, waited for the run of the same commit, and then reused every result. |

Of the last 60 `ci.yml` runs of pull requests, 44 ended in under 60 s, 3 took 60 to 300 s and 13 took longer than 300 s. 9 runs were cancelled by the concurrency group and 4 failed. This record does not say how many of the 44 short runs were reuses, because the cause of a short run was not read from each log.

Turborepo and the gate cache shorten `app-gates` (118 s median). That job has more than 3 minutes of slack, so the wall time does not change. Caching the tests with Turborepo would also stay off the critical path (`app-tests` 179 s, `app-tests-web` 212 s against shards of 430 s and more). It would save runner minutes only.

## Why the touched-screens rule matters

The job `changes` computes the screens that the diff touches (`make touched-screens`, US-QG-02, issue 2666). A file outside `app/packages/web/src` in the paths `app/packages/web/`, `app/packages/e2e/`, `app/config/gates/`, `.github/` and a few more, and every file loose in `shared` or `styles`, selects every screen. The 8 pull requests contain these "all screens" triggers (output of `classify`):

| Pull request | Run(s)                   | "All screens" triggers | What they are                                                                                       |
| ------------ | ------------------------ | ---------------------: | --------------------------------------------------------------------------------------------------- |
| #2887        | 49344661910              |                      1 | `app/config/gates/sheet-register.json`                                                              |
| #2885        | 49316086718, 49313310009 |                      3 | two baseline files in `app/config/gates/baselines/` and a device-check flow in `e2e/support`        |
| #2880        | 49302481324              |                     22 | baselines, `sheet-register.json`, `register.weights.json`, display support files of the e2e package |
| #2873        | 49255401066              |                      1 | `.github/workflows/deploy.yml`                                                                      |
| #2877        | 49254083230              |                      2 | a device-check flow and `web/src/shared/testing/test-setup/test-setup.tsx`                          |
| #2868        | 49251898289              |                     21 | `.github/` workflows and actions (a real trigger: the pipeline itself changed)                      |
| #2875        | 49182184177              |                      3 | a shared pattern (`shared/patterns/.../empty-section.tsx`), a real trigger                          |

All 8 runs ran all 6 shards (264 to 273 tests each, about 1600 tests). In run 49255401066 the change was one deploy workflow and no web file. The two runs of #2885 had 3 triggers and 12 screen units (the baselines and the flow file are not read by a screen).

## Proposals

The estimates are against the 8 measured runs. None is built. Each picked proposal becomes its own issue (FR-DEV-10).

### 1. Narrow the "all screens" rule of `touched-screens`

- **What:** treat as "no screen" the files that no screen reads: the baseline files in `app/config/gates/baselines/`, `device-check` flows, `.github/workflows/deploy.yml`, `CODEOWNERS`, and other workflow files that the UI gates do not read. Keep "all screens" for the files a screen does read (the register, `sheet-register.json`, `register.weights.json`, the display support of the e2e package, `shared` and `styles` of the web package, `ci.yml` and `setup-app`).
- **Estimate:** a run with only such files and no screen change takes about 6 minutes (the other jobs end at 300 to 330 s, plus `results` and `ci-status`) instead of 11 minutes: 5 minutes less. A run with 12 screen units needs 1 or 2 shards: 3 to 4 minutes less. This applies to #2873 (1 run) and #2885 (2 runs), 3 of 8 runs, so the mean gain is about 1.5 minutes per run. It also removes about 6 runner jobs of 8 to 10 minutes in each of those runs.
- **Risk and cost:** small code change in the mapper, with a test for each rule. Whether a baseline file is an input of a UI gate (for example a baseline that the gate compares against) must be read in the gate code first. The mapper and the files it names may be gate files (US-QG-07): check with `make gate-plan` before the work. The owner decides which files may leave the "all" set.

### 2. Cut the straggler: 8 shards instead of 6

- **What:** the slowest shard ended 15 to 173 s (mean 107 s) after the median shard in the 8 runs. The cause is the runner, so a better split of the screens does not remove it (the register weights already balance the test count to 264 to 273 per shard). With 8 shards each shard has 25 % fewer screens: the median test time falls from about 6.9 to about 5.2 minutes, and the slow shard falls with it.
- **Estimate:** about 1.5 minutes less wall time per full run (range 1 to 2 minutes). Runner minutes rise by about 15 %, because 2 more shards each pay about 72 s of setup.
- **Risk and cost:** the workflow comment says that 7 or more heavy jobs share a limit of 20 concurrent jobs (Free plan). With 8 shards one run uses 15 jobs at its peak, so two runs at the same time queue. Run 49255401066 shows the queue at 9, 14 and 47 s. The shard count is in `touched-screens.ts` ("one shard per 17 screens, at most five"; the real limit is 6 today) and in the weights file, and `ci.yml` is a gate file.

### 3. Start the browser image pull at the start of the job

- **What:** `make auth-up-background` already starts Keycloak right after checkout. Start the pull of the pinned Playwright image the same way (a background step before `setup-app`). Then the pull (16 to 48 s) and the Keycloak start (about 29 s) overlap with the 18 s of `setup-app`, and `make ui-gates` finds the image present.
- **Estimate:** 15 to 25 s less per run (the 18 s of `setup-app` no longer add to the wait), and the 280 s outlier is not removed by this. It also shortens every shard, not only the slowest one.
- **Risk and cost:** one step in `ci.yml` (a gate file) and a check that the pull and `docker compose` for Keycloak do not compete for the same disk and network. Low gain for the cost of a workflow edit that needs the owner merge. Considered together with the other tail items that are each under 15 s (the checkout and `setup-app` of `results`, 19 of its 35 s; the 14 to 27 s of `changes` before the shards).

### Not proposed, with the reason

- **Test caching with Turborepo:** the test jobs are off the critical path (see "Caches"). It saves runner minutes, not wall time.
- **More caching of `node_modules` or the image:** the `node_modules` restore takes 7 to 12 s and hits in 100 % of the jobs. A saved image tarball is not faster than the pull of 16 to 48 s.
- **Rebalancing the weights:** the shards already hold 264 to 273 tests, and the spread comes from the runner.

## Build tool: when to measure again

The question about Nx, Bazel and Turborepo is closed (d-137 on 2026-11-26; Turborepo was adopted in #2868). Measure a build tool again only if the repo grows past about 10 packages (it has 5), or if `ci-reuse` becomes hard to maintain.

## Limits

- 8 normal full runs, 1 rerun (shards only) and 1 `reuse` run. Fewer than 10 full runs exist since #2868. The sample is small, and the straggler share (5 of 8 runs lost more than 90 s) can change with another sample.
- The medians in the tables were taken by hand from the tables of the same record, not by a script that is kept. The raw API output and the helper scripts stayed in the session scratchpad.
- The runner CPU and the cause of the slow shard were not measured. The statement "the runner varies" rests on one comparison of two shards that ran the same screens.
- The cause of the 44 runs under 60 s was not read. The share of `ci-reuse` hits in pull request runs is therefore not known; only that the `reuse` job did not run in any full run.
- `GET .../logs` returns the log after the job; the time stamps of the make targets have a resolution of 1 s.
- Savings are estimates from these runs. No change was tried.
