# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

`AGENTS.md`, imported above, holds the workflow, the gates you must not weaken and the definition of done; this file states each of its rules nowhere else. Details load where they apply: path-scoped rules in `.claude/rules/` (specs, domain, packages, CI), playbooks in `.agents/skills/`, agent definitions in `.claude/agents/`, guardrail hooks in `.claude/settings.json`.

## What this repository is

The specs of PflanzenDex, a multi-user, mobile-first plant-keeping PWA with a shared species catalog, social features and an AI assistant, and its app code (`app/`, a TypeScript monorepo). Start with `docs/specs/product/readme.md` (index and conventions), `00-product-overview.md` (principles, domain model, glossary) and `16-releases-and-decisions.md` (releases, decisions, non-goals). `make help` lists the tasks, `make ci` runs every gate.

## Language

English everywhere in the repo (ADR `docs/adr/0004-english-repository.md`; writing rules in `docs/writing-english.md`). German only for the text users see (message tables, read through `texts()`) and quoted prototype terms (`docs/specs/prototype/`). Never mix languages within one file; translate a touched file completely.

## Principles

From `docs/specs/product/00-product-overview.md`; their recurring consequences are in `.claude/rules/domain.md`.

- **P-01:** the AI judges, the code computes and writes.
- **P-02:** one core, many interfaces: web, AI client and notifications share the domain logic.
- **P-03:** writes go only through validating operations; invalid input is rejected, not corrected.
- **P-04:** multi-tenant from day one: every user-related row belongs to an account.
- **P-05:** private by default: nothing leaves the account without explicit sharing.
- **P-06:** specs are executable: acceptance criteria become tests.
- **P-07:** the human delivers only what only the human can; the system computes everything derivable.
- **P-08:** no invented numbers: compare against the user's own history or citable sources (GBIF, Wikipedia), and show "unknown" when a value is unknown.
- **P-09:** every view says what to do next.
- **P-10:** nothing disappears silently.
- **P-11:** mobile first: photo, measuring, watering and moving happen next to the plant.
- **P-12:** the keeper chooses the features; everything outside the core can be switched off, and the data stays.

## Agent sessions and models

Each subagent's fixed rules are in `.claude/agents/<name>.md`; start it with `subagent_type: "<name>"`, and its brief holds only the ticket's facts. The orchestrating session claims tickets and starts one `ticket-lead` per ticket (`docs/guides/operations/parallel-work.md`, "The orchestrating session").

- `ticket-lead`: one claimed ticket from the brief to the merge into `dev`. Taking over another contributor's pull request: skill `takeover-pr`.
- `implementer`: edits, commits and pushes in the claimed worktree. `ui-implementer`: the same for UI and layout tickets. `scout`: read-only search and measurement.
- Read-only reviews: `pr-reviewer`, `security-reviewer`, `design-judge`, `a11y-auditor`. `ci-triager` (red `ci-status`), `device-checker` (rechecks fixes on the devices).
- `illustrator` (SVG motifs), `copywriter` (German wording proposals), `spec-writer` (spec text), `catalog-researcher` (catalog batch attributes).
- Status panel: `/status-panel` (`docs/guides/operations/status-panel.md`).
