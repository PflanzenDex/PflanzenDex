# Nightly fixer

Covers US-QG-02 (issue 2670): when the scheduled `Nightly` run on `dev` fails, an agent reads the failed logs and proposes a fix for each failed job. The nightly itself is `nightly.yml`; the fixer is `nightly-fixer.yml` with its tools in `app/tools/workflow/nightly-fixer/`. The agent's instructions are `.github/nightly-fixer/prompt.md`.

## What a run does

1. **plan** (read-only token): checks that the run is a failed first attempt of `Nightly` on `dev` (or that a maintainer dispatched it with the run id), then lists the failed jobs that can be fixed. A job that already has an open issue with its marker line (`Nightly-fixer-job: <job>`) is skipped.
2. **fix** (environment `nightly-fixer`, read-only token, 60 minutes): checks out the failed commit, downloads the failed logs, runs the agent (`anthropics/claude-code-action`, pinned by commit, model `claude-sonnet-5-6`) and uploads the artifact `nightly-fixer-<run id>`: `report.json` and one `patches/<job>.diff` per proposal.
3. **publish** (environment `nightly-fixer`, app token): checks the report and the patches, then writes. It never runs code from a patch.

Per failed job, the publish step does one of these:

| Outcome   | What is published                                                                                                                                                                                                                                   |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fix`     | A pull request into `dev` from `fix/nightly-<run>-<job>`, with `Closes #<issue>` and an issue labelled `bug`, epic `QG`, priority P1 (the issue carries the marker). The pull request is not a draft; a human reviews and merges it like any other. |
| `gate`    | An issue with the diff in its body and no branch: the fix needs a gate file, and the owner decides.                                                                                                                                                 |
| `unfixed` | An issue with the cause and the log excerpt.                                                                                                                                                                                                        |
| `flake`   | A comment on the open rolling issue labelled `nightly`; no pull request. If that issue does not exist, a fallback issue with the run marker.                                                                                                        |

A run that is already published is not published again: the issues carry the markers, and a job with an open pull request is skipped. Each issue and pull request names the run and the job.

## Owner settings

- Environment `nightly-fixer` with the secret `ANTHROPIC_API_KEY`. The fix and publish jobs use this environment. The Anthropic workspace has a monthly spend limit (owner decision 2026-11-28); a limit reached stops the agent, and the fix job goes red.
- Repository variable `AGENT_APP_ID` (the GitHub App `pflanzendex-agent`). The action still accepts the app id, although GitHub prefers the client id.
- Secret `AGENT_APP_PRIVATE_KEY`, the private key of that app. It is not set yet as of 2027-01-01: the publish job fails at its token step until the owner adds it.
- App permissions: contents write, pull requests write, issues write, on this repository only.
- Whether the environment has required reviewers is the owner's choice. With a reviewer, each nightly fix waits for an approval.

## Switching it off

Disable the workflow `Nightly fixer` in the Actions tab. The nightly keeps running and its failures stay visible as before. To stop the agent alone, remove `ANTHROPIC_API_KEY` from the environment: the fix job then fails before the agent starts.

## What the agent may and may not do

- It gets the failed commit, the logs, a read-only token and the Anthropic key. It may read and edit the checkout and run `make` targets, `pnpm` and read-only `git`. Its allowed tools have no `gh`, no `git push` and no commit; the token it holds has read scopes only.
- The publish job refuses or holds a patch that touches `.github/`, `.claude/`, `.agents/`, the nightly-fixer tools, or any path that `isGateFile` in `.claude/hooks/rules.mjs` matches. A held patch goes into an issue, never into a branch.
- A patch may have at most 30 files and 200 KB. Symlinks, submodules, renames, copies, binaries, quoted paths and any path that leaves the checkout are refused. A `.env` file is refused.
- Before a branch is pushed, publish applies the patch in a fresh worktree of the failed commit, checks that the staged files equal the patch's paths, and commits with the bot identity (`pflanzendex-agent[bot]`) and the trailer `Implementer: claude-sonnet-5-6`.
- Text from the agent (cause, log excerpt) is escaped before it reaches an issue or a pull request: `@name` and `#123` are neutralised and code is fenced. A report that holds a token-looking value (an Anthropic, GitHub or private-key pattern) is refused, and nothing is published from it.

## Residual risks

- The agent runs code of the repository (tests, make targets) on the runner while the Anthropic key is in its process. The subprocess scrub (`CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`) is best effort. A logged or fixture text that injects instructions could make the agent try to read the key. The spend limit bounds the damage; rotate the key when a run shows an unexpected model use.
- The logs and the test fixtures are untrusted text. The agent is told so, but the gates do not depend on its judgment: publish refuses the gate and forbidden paths, and a human merges every pull request (ADR 0005).
- The fixer's own files (this workflow, its prompt, its tools) are reviewed like gate code; the owner answers the gate prompt for them.

## Reading a run

- Actions, "Nightly fixer": the plan step names the failed jobs and the skipped ones. The fix step holds the agent's log. The artifact `nightly-fixer-<run id>` holds the report and the patches.
- The publish step prints one row per job: outcome, action, issue and pull request numbers. A refusal prints the reason and turns the job red; nothing is published after a refusal.
- A rerun: dispatch `Nightly fixer` with the run id (digits). It starts a new agent run and spends again; the publish step skips what already exists.

## Not verified yet

The first real run checks the parts that no test can: the app token step, the headless permission handling of `claude-code-action` with `allowed_bots`, and the board step of the issue CLI, which may print a warning under the app token (the issue is still created). Until that run, treat the pipeline as built but not proven.
