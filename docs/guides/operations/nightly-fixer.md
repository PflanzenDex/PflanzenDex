# Nightly fixer

Covers US-QG-02 (issue 2670): when the scheduled `Nightly` run on `dev` fails, an agent reads the failed logs and proposes a fix for each failed job. The nightly itself is `nightly.yml`; the fixer is `nightly-fixer.yml` with its tools in `app/tools/workflow/nightly-fixer/`. The agent's instructions are `.github/nightly-fixer/prompt.md`.

## What a run does

1. **plan** (read-only token): checks that the run is a failed first attempt of `Nightly` on `dev` (or that a maintainer dispatched it with the run id), then lists the failed jobs that can be fixed. A job is skipped when an open issue of the bot ends with its job marker: the last two non-empty lines are `Nightly-fixer-job: <job>` and `Nightly-fixer-run: <run id>`. A marker quoted in the middle of an issue does not count.
2. **fix** (environment `nightly-fixer`, read-only token, 60 minutes): checks out the failed commit, installs Node, pnpm and the dependencies without a cache, downloads the failed logs and installs bubblewrap for the agent's subprocesses (the step fails when bubblewrap does not run). It runs the agent (`anthropics/claude-code-action`, pinned by commit, model `claude-sonnet-5-6`), refuses the upload when a file of the output holds a token-looking string or the output holds a link, and uploads the artifact `nightly-fixer-<run id>`: `report.json` and one `patches/<job>.diff` per proposal.
3. **publish** (environment `nightly-fixer`, app token): checks every patch and the report for token-looking strings before the first write, then checks the report and the patches, then writes. It never runs code from a patch. Every action of the three jobs is pinned by its full commit SHA.

Per failed job, the publish step does one of these:

| Outcome   | What is published                                                                                                                                                                                                                                                                                                                                                            |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fix`     | A pull request into `dev` from `fix/nightly-<run>-<job>`, with `Closes #<issue>`, and an issue labelled `bug`, epic `QG`, priority P1 (the issue carries the markers). The pull request is not a draft. Nothing in the workflow merges it, but a human merge is not enforced: any agent session can run `make merge` on it (an open owner decision, see the residual risks). |
| `gate`    | An issue with the diff in its body and no branch: the fix needs a gate file, and the owner decides.                                                                                                                                                                                                                                                                          |
| `unfixed` | An issue with the cause and the log excerpt.                                                                                                                                                                                                                                                                                                                                 |
| `flake`   | A comment on the open rolling issue labelled `nightly`, saying that the agent reports a pass on a rerun. Publish does not check that claim, and opens no pull request. If that issue does not exist, a fallback issue with the run marker.                                                                                                                                   |

A run that is already published is not published again. A fix is skipped when its branch already has a pull request of this repository by the bot (open, merged or closed); the fork check uses the API's cross-repository flag. A gate or unfixed entry is skipped when an issue with its markers exists. Publish takes the steps in the order push, issue, pull request. A failed publish is resumed by re-running its job in Actions, not by a new dispatch: the re-run reuses an existing remote branch or issue, adds the missing pull request, never forces a push and starts no agent run. A dispatch resumes nothing, because an open issue of the bot with the job's marker blocks that job in the plan (see the rerun item below). Whether the re-run still finds the plan outputs and the artifact of the first attempt is not verified on GitHub yet (see "Not verified yet"). Each issue and pull request names the run and the job.

## Owner settings

- Environment `nightly-fixer` with the secret `ANTHROPIC_API_KEY`. The fix and publish jobs use this environment. The Anthropic workspace has a monthly spend limit (owner decision 2026-11-28); a limit reached stops the agent, and the fix job goes red.
- Repository variable `AGENT_APP_ID` (the GitHub App `pflanzendex-agent`). The action still accepts the app id, although GitHub prefers the client id.
- Secret `AGENT_APP_PRIVATE_KEY`, the private key of that app. It is not set yet as of 2027-01-01: the publish job fails at its token step until the owner adds it.
- App permissions: contents write, pull requests write, issues write, on this repository only.
- Whether the environment has required reviewers is the owner's choice. With a reviewer, each nightly fix waits for an approval.

## Switching it off

Disable the workflow `Nightly fixer` in the Actions tab. The nightly keeps running and its failures stay visible as before. To stop the agent alone, remove `ANTHROPIC_API_KEY` from the environment: the fix job then fails before the agent starts.

## What the agent may and may not do

- It gets the failed commit, the logs, a read-only token and the Anthropic key. It may read and edit the checkout, run `make` targets and `pnpm`, and run read-only `git` with `git add -N` and `git restore`. Its allowed tools have no `gh`, no `git push`, no commit and no `git clean`; the token it holds has read scopes only.
- The agent restores its own changes with `git restore` and writes each patch limited to its job's paths.
- Publish holds a patch that touches `.github/`, `.claude/`, `.agents/`, the nightly-fixer tools, or any path that `isGateFile` in `.claude/hooks/rules.mjs` matches. Gate names compare case-insensitively. Config files that git, pnpm or the agent read from the checkout (`.gitattributes`, `.gitmodules`, `.lfsconfig`, `.npmrc`, `.pnpmfile.cjs`, `.mcp.json`) are held anywhere in the tree, and so is a `.env` file. The root files `Makefile`, `AGENTS.md`, `CLAUDE.md` and `CONTRIBUTING.md` are an explicit list in the publish code, because `rules.mjs` exports no list of gate files. A held patch goes into an issue, never into a branch.
- A patch may have at most 30 files and 200 KB. Symlinks, submodules, renames, copies, binaries, quoted paths, a mode other than 100644 or 100755 and any path that leaves the checkout are held. The parser also holds a patch with text before its first `diff --git` and a second `---`/`+++` pair in one file's header.
- Before any branch is pushed, publish applies the patch in a fresh worktree of the failed commit, after `git apply --check`. It then checks `git status --porcelain -z --untracked-files=all`: exactly the patch's paths must be changed. It stages those paths and checks `git diff --cached --raw -z --no-renames`: exactly those paths, with modes 100644, 100755 or a deletion. It commits with the bot identity (`pflanzendex-agent[bot]`) and the trailer `Implementer: claude-sonnet-5-6`. Local git runs with an empty `GH_TOKEN`; only `gh`, the issue CLI and the push get the app token.
- Text from the agent (cause, log excerpt, the reasons of a refusal) is escaped before it reaches an issue or a pull request: `@name` and `#123` are neutralised, and the agent's text is fenced. The cause is the agent's report, labelled as such; publish does not check it.
- A report or patch that holds a token-looking value (an Anthropic, GitHub or private-key pattern) refuses the whole run before the first write. The fix job runs the same check on its output before the upload.
- A body that would pass 65,536 characters is cut: the diff in the issue is shortened to fit, with a note that names the run artifact `nightly-fixer-<run id>`, which holds the full patch. The other entries are still published.

## Residual risks

- The agent runs repository code (tests, make targets) on the runner while the Anthropic key is in its process. Its subprocesses get a scrubbed environment (`CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`, best effort) and a bubblewrap sandbox, but the runner has sudo, Docker access and open network egress. Text injected through a log or a fixture could still make the agent read the key and send it out. The monthly spend limit bounds the damage; rotate the key when a run shows an unexpected model use.
- The logs and the test fixtures are untrusted text. The agent is told so, but the gates do not depend on its judgment: publish holds gate and forbidden paths, and the fixer merges nothing. Whether a human merges each fixer pull request is not enforced yet (see "What a run does").
- The token scan matches the plain prefixes only: an encoded or split secret passes it.
- `ACTIONS_STEP_DEBUG` makes the full agent output visible in the run log. Secret masking covers the exact values, not encoded ones.
- Both secrets (the Anthropic key and the app's private key) sit in one environment, `nightly-fixer`. A job added to the environment later could read both.
- A remote branch that already exists is reused without checking its content against the patch.
- `allowed_bots` (`github-actions[bot]`, `pflanzendex-agent[bot]`), the bot commit identity without an account id and the headless permission handling are not verified; see "Not verified yet".
- The fixer's own files (this workflow, its prompt, its tools) are reviewed like gate code; the owner answers the gate prompt for them.

## Reading a run

- Actions, "Nightly fixer": the plan step names the failed jobs and the skipped ones. The fix step holds the agent's log. The artifact `nightly-fixer-<run id>` holds the report and the patches.
- The publish step prints one row per job: outcome, action, issue and pull request numbers. A refusal prints the reason and turns the job red; nothing is published after a refusal.
- A rerun: dispatch `Nightly fixer` with the run id (digits). It starts a new agent run and spends again, but only for a failed job with no open issue of the bot; publish skips only what the outcome needs and that already exists. A dispatch does not resume a failed publish of the run: for that, re-run the failed publish job in Actions (see the resume sentence above).

## Not verified yet

The first real run checks the parts that no test can: the app token step, the headless permission handling of `claude-code-action` (the PreToolUse "ask" decision, the `Read(//proc/**)` pattern and the redirect in `git diff ... > file` under `Bash(git diff:*)`), `allowed_bots`, the bot commit without an account id, the bubblewrap step's effect on the agent's Bash, and the board step of the issue CLI, which may print a warning under the app token (the issue is still created), and a re-run of the failed publish job alone, which must still find the plan outputs and the artifact of the first attempt. Until that run, treat the pipeline as built but not proven.
